import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { getOverview } from '../lib/aws.mjs';

const now = new Date('2026-12-08T20:00:00Z');
const live = { AWS_PROMPTER_MODE: 'live', AWS_REGION: 'eu-central-1' };
const noRows = { send: async () => ({}) };

test('demo never reads the AWS clients and uses clearly synthetic, current dates', async () => {
  let calls = 0;
  const deny = { send: async () => { calls += 1; throw new Error(); } };
  const result = await getOverview({
    env: { AWS_REGION: 'eu-west-1' },
    now,
    clients: { ec2: deny, cloudwatch: deny, backup: deny },
  });

  assert.equal(calls, 0);
  assert.equal(result.mode, 'demo');
  assert.equal(result.region, 'eu-west-1');
  assert.equal(result.generatedAt, now.toISOString());
  assert.ok(result.instances.length > 0);
  assert.ok(result.instances.every(({ availabilityZone }) => availabilityZone.startsWith('eu-west-1')));
  assert.ok(result.alarms.every(({ updatedAt }) => Date.parse(updatedAt) < now.getTime()));
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.truncated, {});
});

test('live uses the exact read operations, pagination and filters, and normalizes fields', async () => {
  const ec2Calls = [];
  const ec2 = {
    send: async (command, { abortSignal }) => {
      assert.equal(command.constructor.name, 'DescribeInstancesCommand');
      assert.ok(abortSignal instanceof AbortSignal);
      ec2Calls.push(command.input);
      if (!command.input.NextToken) return {
        Reservations: [{ Instances: [{ InstanceId: 'i-z', Tags: [{ Key: 'Name', Value: 'worker\n z' }, { Key: 'PrivateTag', Value: 'not passed downstream' }], State: { Name: 'running' }, InstanceType: 't3.micro', Placement: { AvailabilityZone: 'eu-central-1b' }, PrivateIpAddress: '10.0.2.123' }] }],
        NextToken: 'page-2',
      };
      return { Reservations: [{ Instances: [{ InstanceId: 'i-a' }] }, {}] };
    },
  };
  const cloudwatch = {
    send: async (command) => {
      assert.equal(command.constructor.name, 'DescribeAlarmsCommand');
      assert.deepEqual(command.input.AlarmTypes, ['MetricAlarm', 'CompositeAlarm']);
      assert.equal(command.input.StateValue, 'ALARM');
      assert.equal(command.input.MaxRecords, 100);
      return {
        MetricAlarms: [{ AlarmName: 'CPU', StateValue: 'ALARM', StateReason: 'A\r\nB', StateUpdatedTimestamp: now }],
        CompositeAlarms: [{ AlarmName: 'Composite', StateValue: 'ALARM' }],
      };
    },
  };
  const backup = {
    send: async (command) => {
      assert.equal(command.constructor.name, 'ListBackupJobsCommand');
      assert.equal(command.input.ByState, 'FAILED');
      assert.equal(command.input.ByCreatedAfter.toISOString(), '2026-12-01T20:00:00.000Z');
      assert.equal(command.input.MaxResults, 100);
      return { BackupJobs: [{ BackupJobId: 'b-1', ResourceType: 'EC2', ResourceName: 'worker', CreationDate: now, State: 'FAILED', StatusMessage: 'problem\t found' }] };
    },
  };

  const result = await getOverview({ env: live, now, clients: { ec2, cloudwatch, backup } });
  assert.equal(result.mode, 'live');
  assert.deepEqual(ec2Calls, [{ MaxResults: 100, NextToken: undefined }, { MaxResults: 100, NextToken: 'page-2' }]);
  assert.deepEqual(result.instances, [
    { id: 'i-a', name: 'i-a', state: '', type: '', availabilityZone: '' },
    { id: 'i-z', name: 'worker z', state: 'running', type: 't3.micro', availabilityZone: 'eu-central-1b' },
  ]);
  assert.deepEqual(result.alarms, [
    { name: 'CPU', state: 'ALARM', reason: 'A B', updatedAt: now.toISOString() },
    { name: 'Composite', state: 'ALARM', reason: '', updatedAt: null },
  ]);
  assert.deepEqual(result.backups, [{ id: 'b-1', resourceType: 'EC2', resourceName: 'worker', state: 'FAILED', createdAt: now.toISOString(), message: 'problem found' }]);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.truncated, {});
});

test('live paginates at most five times and marks truncated lists', async () => {
  let calls = 0;
  const ec2 = { send: async () => {
    calls += 1;
    return { Reservations: [{ Instances: [{ InstanceId: `i-${calls}` }] }], NextToken: `more-${calls}` };
  } };
  const result = await getOverview({ env: live, now, clients: { ec2, cloudwatch: noRows, backup: noRows } });
  assert.equal(calls, 5);
  assert.equal(result.instances.length, 5);
  assert.deepEqual(result.truncated, { instances: true });
  assert.deepEqual(result.errors, {});
});

test('live returns available service results and never exposes raw AWS errors', async () => {
  const secret = 'AWS session token from a raw AWS error';
  const ec2 = { send: async () => {
    throw Object.assign(new Error(secret), { name: 'AccessDeniedException' });
  } };
  let backupCalls = 0;
  const backup = { send: async () => {
    backupCalls += 1;
    if (backupCalls > 1) throw new Error(secret);
    return { BackupJobs: [{ BackupJobId: 'b-1' }], NextToken: 'broken-page' };
  } };
  const result = await getOverview({ env: live, now, clients: { ec2, cloudwatch: noRows, backup } });
  assert.match(result.errors.instances, /Lesezugriff/u);
  assert.ok(result.errors.backups);
  assert.deepEqual(result.truncated, { backups: true });
  assert.equal(result.backups.length, 1);
  assert.deepEqual(result.alarms, []);
  assert.equal(JSON.stringify(result).includes(secret), false);
});

test('an unresponsive AWS client is aborted without blocking the other sections', async () => {
  let observedSignal;
  const ec2 = { send: (_command, { abortSignal }) => {
    observedSignal = abortSignal;
    return new Promise(() => {});
  } };
  const result = await getOverview({ env: live, now, clients: { ec2, cloudwatch: noRows, backup: noRows }, timeoutMs: 15 });
  assert.equal(observedSignal.aborted, true);
  assert.match(result.errors.instances, /nicht rechtzeitig/u);
  assert.deepEqual(result.backups, []);
});

test('example IAM policy allows only three read operations in the default region', async () => {
  const policy = JSON.parse(await readFile(new URL('../examples/iam-read-policy.json', import.meta.url), 'utf8'));
  assert.equal(policy.Statement.length, 1);
  assert.deepEqual(policy.Statement[0].Action, ['ec2:DescribeInstances', 'cloudwatch:DescribeAlarms', 'backup:ListBackupJobs']);
  assert.equal(policy.Statement[0].Condition.StringEquals['aws:RequestedRegion'], 'eu-central-1');
});
