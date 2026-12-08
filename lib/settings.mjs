import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DEFAULT_OPENAI_MODEL } from './chat.mjs';

const DEFAULT_REGION = 'eu-central-1';
const FILE_NAME = 'settings.json';
const MAX_FILE_BYTES = 4096;
const pendingWrites = new Map();
const scopeSecret = (globalThis[Symbol.for('aws-prompter.settings.scopeSecret')] ??= randomBytes(32));

export class SettingsError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'SettingsError';
    this.status = status;
  }
}

const invalidSettings = () => new SettingsError('Die Einstellungen enthalten ungültige Felder.');
const unreadableSettings = () => new SettingsError('Die lokalen Einstellungen konnten nicht gelesen werden. Prüfe die Datei und ihre Zugriffsrechte.', 500);
const unwritableSettings = () => new SettingsError('Die lokalen Einstellungen konnten nicht gespeichert werden. Prüfe die Zugriffsrechte.', 500);
const trim = (value) => (typeof value === 'string' ? value.trim() : '');

const validators = {
  mode: (value) => value === 'demo' || value === 'live',
  region: (value) => typeof value === 'string' && value.length <= 48 && /^[a-z]{2,6}(?:-[a-z0-9]+){1,5}-[1-9][0-9]?$/.test(value),
  awsProfile: (value) => typeof value === 'string' && (value === '' || /^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$/.test(value)),
  openAIModel: (value) => typeof value === 'string' && (value === '' || /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)),
  openAIKey: (value) => value === null || (typeof value === 'string' && /^sk-[a-zA-Z0-9_-]{8,509}$/.test(value)),
  onboardingDone: (value) => typeof value === 'boolean',
};

const invalidFieldMessages = {
  mode: 'Wähle den Demo- oder Live-Modus.',
  region: 'Gib eine gültige AWS-Region ein, zum Beispiel eu-central-1.',
  awsProfile: 'Prüfe den Namen des AWS-Profils.',
  openAIModel: 'Prüfe den Namen des OpenAI-Modells.',
  openAIKey: 'Gib einen gültig formatierten OpenAI-API-Schlüssel ein.',
  onboardingDone: 'Der Status der Ersteinrichtung ist ungültig.',
};

function validate(input, allowEmpty = false) {
  const proto = input && typeof input === 'object' ? Object.getPrototypeOf(input) : undefined;
  if (proto !== Object.prototype && proto !== null) throw invalidSettings();
  const entries = Object.entries(input);
  if (!entries.length && !allowEmpty) throw invalidSettings();
  const result = {};
  for (const [field, original] of entries) {
    if (!Object.hasOwn(validators, field)) throw invalidSettings();
    const value = typeof original === 'string' ? original.trim() : original;
    if (!validators[field](value)) throw new SettingsError(invalidFieldMessages[field]);
    result[field] = value;
  }
  return result;
}

function isPrivate(info) {
  if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) return false;
  return typeof process.getuid !== 'function' || info.uid === process.getuid();
}

async function assertDirectory(directory, create = false) {
  if (create) {
    try {
      await mkdir(directory, { mode: 0o700 });
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
  }
  let info;
  try {
    info = await lstat(directory);
  } catch (error) {
    if (!create && error?.code === 'ENOENT') return false;
    throw error;
  }
  // Do not follow a settings directory symlink.
  if (!info.isDirectory() || !isPrivate(info)) throw unreadableSettings();
  return true;
}

async function readStored(directory) {
  let file;
  try {
    if (!(await assertDirectory(directory))) return {};
    const path = join(directory, FILE_NAME);
    let info;
    try {
      info = await lstat(path);
    } catch (error) {
      if (error?.code === 'ENOENT') return {};
      throw error;
    }
    if (!info.isFile() || info.nlink !== 1 || !isPrivate(info) || info.size > MAX_FILE_BYTES) throw unreadableSettings();
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    file = await open(path, flags);
    info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || !isPrivate(info) || info.size > MAX_FILE_BYTES) throw unreadableSettings();
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > MAX_FILE_BYTES) throw unreadableSettings();
    return validate(JSON.parse(buffer.toString('utf8', 0, offset)), true);
  } catch (error) {
    if (error?.code === 'ENOENT' && !file) return {};
    throw unreadableSettings();
  } finally {
    await file?.close().catch(() => {});
  }
}

async function writeStored(directory, data) {
  const temporary = join(directory, `.settings-${randomUUID()}.tmp`);
  let file;
  try {
    await assertDirectory(directory, true);
    file = await open(temporary, 'wx', 0o600);
    await file.writeFile(`${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await file.sync();
    await file.close();
    file = null;
    await rename(temporary, join(directory, FILE_NAME));
  } catch {
    throw unwritableSettings();
  } finally {
    await file?.close().catch(() => {});
    await unlink(temporary).catch(() => {});
  }
}

function enqueueWrite(directory, work) {
  const previous = pendingWrites.get(directory) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(work);
  pendingWrites.set(directory, next);
  return next.finally(() => {
    if (pendingWrites.get(directory) === next) pendingWrites.delete(directory);
  });
}

function effective(stored, env) {
  return {
    AWS_PROMPTER_MODE: stored.mode ?? (env.AWS_PROMPTER_MODE === 'live' ? 'live' : 'demo'),
    AWS_REGION: stored.region ?? (trim(env.AWS_REGION) || DEFAULT_REGION),
    AWS_PROFILE: stored.awsProfile || trim(env.AWS_PROFILE),
    OPENAI_MODEL: stored.openAIModel || trim(env.OPENAI_MODEL) || DEFAULT_OPENAI_MODEL,
    OPENAI_API_KEY: stored.openAIKey || trim(env.OPENAI_API_KEY),
  };
}

function publicSettings(stored, values) {
  return {
    mode: values.AWS_PROMPTER_MODE,
    region: values.AWS_REGION,
    awsProfile: values.AWS_PROFILE,
    openAIModel: values.OPENAI_MODEL,
    openAIKeyConfigured: Boolean(values.OPENAI_API_KEY),
    openAIKeySource: stored.openAIKey ? 'settings' : (values.OPENAI_API_KEY ? 'env' : 'none'),
    onboardingDone: stored.onboardingDone === true,
    // Opaque for this server process. The browser cannot derive the credentials from this identifier.
    scopeId: createHmac('sha256', scopeSecret).update(JSON.stringify(values)).digest('hex'),
  };
}

const settingsDirectory = (directory) => resolve(directory ?? join(process.cwd(), '.aws-prompter'));

export async function getRuntimeSettings({ env = process.env, directory } = {}) {
  return effective(await readStored(settingsDirectory(directory)), env);
}

export async function getSettingsSnapshot({ env = process.env, directory } = {}) {
  const stored = await readStored(settingsDirectory(directory));
  const values = effective(stored, env);
  return { env: values, settings: publicSettings(stored, values) };
}

export async function getPublicSettings(options) {
  return (await getSettingsSnapshot(options)).settings;
}

export async function updateSettings(patch, { env = process.env, directory } = {}) {
  const changes = validate(patch);
  const path = settingsDirectory(directory);
  return enqueueWrite(path, async () => {
    const stored = { ...(await readStored(path)), ...changes };
    if (stored.openAIKey === null) delete stored.openAIKey;
    if (stored.awsProfile === '') delete stored.awsProfile;
    if (stored.openAIModel === '') delete stored.openAIModel;
    await writeStored(path, stored);
    return publicSettings(stored, effective(stored, env));
  });
}
