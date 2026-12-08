import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getPublicSettings, getRuntimeSettings, getSettingsSnapshot, SettingsError, updateSettings } from '../lib/settings.mjs';

const savedKey = 'sk-test-settings-local';
const envKey = 'sk-test-settings-env';

function publicFields({ scopeId, ...fields }) {
  assert.match(scopeId, /^[a-f0-9]{64}$/);
  return fields;
}

async function fixture(t, env = {}) {
  const base = await mkdtemp(join(tmpdir(), 'aws-prompter-settings-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const directory = join(base, '.aws-prompter');
  return { base, directory, file: join(directory, 'settings.json'), options: { directory, env } };
}

test('first run starts in demo without creating a settings file', async (t) => {
  const { directory, options } = await fixture(t, { UNRELATED_SECRET: 'not part of app settings' });
  assert.deepEqual(publicFields(await getPublicSettings(options)), {
    mode: 'demo', region: 'eu-central-1', awsProfile: '', openAIModel: 'gpt-5-mini',
    openAIKeyConfigured: false, openAIKeySource: 'none', onboardingDone: false,
  });
  assert.deepEqual(await getRuntimeSettings(options), {
    AWS_PROMPTER_MODE: 'demo', AWS_REGION: 'eu-central-1', AWS_PROFILE: '', OPENAI_MODEL: 'gpt-5-mini', OPENAI_API_KEY: '',
  });
  await assert.rejects(lstat(directory), { code: 'ENOENT' });
});

test('settings override environment without returning the OpenAI key', async (t) => {
  const env = Object.freeze({ AWS_PROMPTER_MODE: 'live', AWS_REGION: 'us-west-2', AWS_PROFILE: 'via-env', OPENAI_MODEL: 'via-env-model', OPENAI_API_KEY: envKey });
  const { options } = await fixture(t, env);
  const fromEnv = await getPublicSettings(options);
  assert.deepEqual(publicFields(fromEnv), {
    mode: 'live', region: 'us-west-2', awsProfile: 'via-env', openAIModel: 'via-env-model',
    openAIKeyConfigured: true, openAIKeySource: 'env', onboardingDone: false,
  });
  const result = await updateSettings({
    mode: 'demo', region: 'eu-central-2', awsProfile: 'my-readonly', openAIModel: 'gpt-5-mini', openAIKey: `  ${savedKey}  `, onboardingDone: true,
  }, options);
  assert.deepEqual(publicFields(result), {
    mode: 'demo', region: 'eu-central-2', awsProfile: 'my-readonly', openAIModel: 'gpt-5-mini',
    openAIKeyConfigured: true, openAIKeySource: 'settings', onboardingDone: true,
  });
  assert.deepEqual(await getPublicSettings(options), result);
  assert.deepEqual(await getRuntimeSettings(options), {
    AWS_PROMPTER_MODE: 'demo', AWS_REGION: 'eu-central-2', AWS_PROFILE: 'my-readonly', OPENAI_MODEL: 'gpt-5-mini', OPENAI_API_KEY: savedKey,
  });
  for (const publicData of [fromEnv, result]) {
    const payload = JSON.stringify(publicData);
    assert.equal(payload.includes(savedKey) || payload.includes(envKey), false);
    assert.equal(Object.hasOwn(publicData, 'openAIKey'), false);
  }
});

test('blank overrides and removed local keys fall back to environment values', async (t) => {
  const { options, file } = await fixture(t, { AWS_PROFILE: 'from-env', OPENAI_MODEL: 'model-from-env', OPENAI_API_KEY: envKey });
  await updateSettings({ awsProfile: 'local-profile', openAIModel: 'local-model', openAIKey: savedKey }, options);
  await updateSettings({ region: 'eu-west-1' }, options);
  assert.equal((await getRuntimeSettings(options)).OPENAI_API_KEY, savedKey);

  const reverted = await updateSettings({ awsProfile: '', openAIModel: '', openAIKey: null }, options);
  assert.equal(reverted.awsProfile, 'from-env');
  assert.equal(reverted.openAIModel, 'model-from-env');
  assert.equal(reverted.openAIKeySource, 'env');
  assert.equal((await getRuntimeSettings(options)).OPENAI_API_KEY, envKey);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { region: 'eu-west-1' });
});

test('patches are validated as a whole and never echo submitted secrets', async (t) => {
  const { options, file } = await fixture(t);
  await updateSettings({ onboardingDone: true }, options);
  const badKey = 'sk-with whitespace';
  const invalid = [
    null, [], {}, { otherKey: savedKey }, { region: 'https://example.invalid' },
    { mode: 'live', openAIKey: badKey }, { awsProfile: 'profile"evil' }, { openAIModel: 'model\nname' },
    { onboardingDone: 'true' }, JSON.parse('{"__proto__":{}}'),
  ];
  for (const patch of invalid) {
    await assert.rejects(updateSettings(patch, options), (error) => {
      assert.ok(error instanceof SettingsError);
      assert.equal(error.status, 400);
      assert.equal(error.message.includes(savedKey) || error.message.includes(badKey), false);
      return true;
    });
  }
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { onboardingDone: true });
});

test('concurrent patches preserve distinct changes and use private file permissions', async (t) => {
  const { options, directory, file } = await fixture(t);
  await Promise.all([
    updateSettings({ mode: 'live', region: 'eu-central-2' }, options),
    updateSettings({ openAIKey: savedKey }, options),
    updateSettings({ onboardingDone: true, awsProfile: 'aws-readonly' }, options),
  ]);
  assert.deepEqual(publicFields(await getPublicSettings(options)), {
    mode: 'live', region: 'eu-central-2', awsProfile: 'aws-readonly', openAIModel: 'gpt-5-mini',
    openAIKeyConfigured: true, openAIKeySource: 'settings', onboardingDone: true,
  });
  assert.deepEqual(await readdir(directory), ['settings.json']);
  if (process.platform !== 'win32') {
    assert.equal((await lstat(directory)).mode & 0o777, 0o700);
    assert.equal((await lstat(file)).mode & 0o777, 0o600);
  }
});

test('the chat scope matches the same runtime snapshot and changes when effective credentials change', async (t) => {
  const { options } = await fixture(t);
  const initial = await getPublicSettings(options);
  const acknowledged = await updateSettings({ onboardingDone: true }, options);
  assert.equal(acknowledged.scopeId, initial.scopeId);
  const firstKey = await updateSettings({ openAIKey: savedKey }, options);
  const secondKey = await updateSettings({ openAIKey: envKey }, options);
  assert.notEqual(firstKey.scopeId, initial.scopeId);
  assert.notEqual(secondKey.scopeId, firstKey.scopeId);
  const snapshot = await getSettingsSnapshot(options);
  assert.equal(snapshot.settings.scopeId, secondKey.scopeId);
  assert.equal(snapshot.env.OPENAI_API_KEY, envKey);
});

test('malformed and oversize settings fail without echoing values', async (t) => {
  const { options, file, directory } = await fixture(t);
  await mkdir(directory, { mode: 0o700 });
  for (const invalid of [`{"openAIKey":"${savedKey}`, JSON.stringify({ unexpected: savedKey }), savedKey.repeat(500)]) {
    await writeFile(file, invalid, { mode: 0o600 });
    await assert.rejects(getPublicSettings(options), (error) => {
      assert.equal(error.status, 500);
      assert.equal(error.message.includes(savedKey), false);
      return true;
    });
  }
});

test('unsafe local permissions and symlinked files cannot be read or overwritten', { skip: process.platform === 'win32' }, async (t) => {
  const { options, file, directory, base } = await fixture(t);
  await updateSettings({ openAIKey: savedKey }, options);
  await chmod(file, 0o644);
  await assert.rejects(getPublicSettings(options), { status: 500 });
  await assert.rejects(updateSettings({ mode: 'live' }, options), { status: 500 });
  await rm(file);

  const target = join(base, 'target.json');
  const targetData = JSON.stringify({ openAIKey: savedKey });
  await writeFile(target, targetData, { mode: 0o600 });
  await symlink(target, file);
  await assert.rejects(getRuntimeSettings(options), { status: 500 });
  await assert.rejects(updateSettings({ mode: 'live' }, options), { status: 500 });
  assert.equal(await readFile(target, 'utf8'), targetData);

  await rm(directory, { recursive: true });
  await symlink(base, directory);
  await assert.rejects(getPublicSettings(options), { status: 500 });
});
