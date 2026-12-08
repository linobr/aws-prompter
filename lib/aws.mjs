import { BackupClient, ListBackupJobsCommand } from '@aws-sdk/client-backup';
import { CloudWatchClient, DescribeAlarmsCommand } from '@aws-sdk/client-cloudwatch';
import { DescribeInstancesCommand, EC2Client } from '@aws-sdk/client-ec2';
import { fromIni } from '@aws-sdk/credential-provider-ini';

const PAGE_SIZE = 100;
const PAGE_LIMIT = 5;
const DEADLINE_MS = 8_000;
const HOUR_MS = 60 * 60 * 1_000;
const BACKUP_WINDOW_MS = 7 * 24 * HOUR_MS;

const serviceNames = {
  instances: 'EC2-Instanzen',
  alarms: 'CloudWatch-Alarme',
  backups: 'Backup-Jobs',
};

function clean(value, length = 160) {
  return typeof value === 'string'
    ? value.replace(/[\s\u0000-\u001f\u007f]+/gu, ' ').trim().slice(0, length)
    : '';
}

function toIso(value) {
  if (!(value instanceof Date) && typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function withDeadline(load, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('AWS read deadline exceeded');
      error.name = 'DeadlineError';
      controller.abort();
      reject(error);
    }, timeoutMs);
  });

  return Promise.race([Promise.resolve().then(() => load(controller.signal)), deadline])
    .finally(() => clearTimeout(timer));
}

async function readPages(load, unpack, timeoutMs) {
  const items = [];
  try {
    return await withDeadline(async (signal) => {
      let token;
      const seen = new Set();
      for (let i = 0; i < PAGE_LIMIT; i += 1) {
        const page = await load(token, signal);
        // A late response must not append data after the deadline was returned.
        signal.throwIfAborted();
        items.push(...unpack(page));
        token = page.NextToken;
        if (!token) return { items, truncated: false };
        if (seen.has(token)) break;
        seen.add(token);
      }
      return { items, truncated: true };
    }, timeoutMs);
  } catch (error) {
    return { items, error, truncated: items.length > 0 };
  }
}

function describeError(key, error) {
  if (error?.name === 'DeadlineError' || error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    return `${serviceNames[key]} konnten nicht rechtzeitig geladen werden.`;
  }
  if (error?.name === 'CredentialsProviderError' || error?.name === 'ExpiredToken' || error?.name === 'ExpiredTokenException') {
    return `${serviceNames[key]} konnten nicht geladen werden. Prüfe die AWS-Anmeldung.`;
  }
  if (['AccessDenied', 'AccessDeniedException', 'UnauthorizedOperation'].includes(error?.name)) {
    return `Lesezugriff für ${serviceNames[key]} fehlt.`;
  }
  return `${serviceNames[key]} konnten nicht geladen werden.`;
}

export function createClients(region, profile) {
  const config = { region, maxAttempts: 2, ...(profile ? { credentials: fromIni({ profile }) } : {}) };
  // An explicit app profile applies only to these clients. Otherwise the SDK uses its default chain.
  return {
    ec2: new EC2Client(config),
    cloudwatch: new CloudWatchClient(config),
    backup: new BackupClient(config),
  };
}

function demoOverview(region, generatedAt) {
  const ago = (hours) => new Date(Date.parse(generatedAt) - hours * HOUR_MS).toISOString();
  const instances = [
    { id: 'i-00000000000000001', name: 'api-prod-01', state: 'running', type: 't3.small', availabilityZone: `${region}a` },
    { id: 'i-00000000000000002', name: 'worker-prod-01', state: 'running', type: 't3.medium', availabilityZone: `${region}b` },
    { id: 'i-00000000000000003', name: 'bastion-dev', state: 'stopped', type: 't3.micro', availabilityZone: `${region}a` },
  ];
  const alarms = [
    { name: 'api-prod-01-cpu-high', state: 'ALARM', reason: 'Die CPU-Auslastung lag in drei Messintervallen über 85 %.', updatedAt: ago(0.35) },
    { name: 'queue-backlog-high', state: 'ALARM', reason: 'Die älteste Nachricht in der Warteschlange ist älter als 10 Minuten.', updatedAt: ago(1.2) },
  ];
  const backups = [
    { id: '00000000-0000-4000-8000-000000000001', resourceType: 'EC2', resourceName: 'worker-prod-01', state: 'FAILED', createdAt: ago(5), message: 'Die zugewiesene Backup-Rolle hatte keinen Zugriff auf den Verschlüsselungsschlüssel.' },
  ];
  return { mode: 'demo', region, generatedAt, instances, alarms, backups, errors: {}, truncated: {} };
}

function unpackInstances(page) {
  return (page.Reservations ?? []).flatMap(({ Instances = [] }) => Instances).flatMap((item) => {
    const id = clean(item.InstanceId);
    if (!id) return [];
    return [{
      id,
      name: clean(item.Tags?.find((tag) => tag.Key === 'Name')?.Value) || id,
      state: clean(item.State?.Name),
      type: clean(item.InstanceType),
      availabilityZone: clean(item.Placement?.AvailabilityZone),
    }];
  });
}

function unpackAlarms(page) {
  return [...(page.MetricAlarms ?? []), ...(page.CompositeAlarms ?? [])].flatMap((item) => {
    const name = clean(item.AlarmName);
    if (!name) return [];
    return [{
      name,
      state: clean(item.StateValue) || 'ALARM',
      reason: clean(item.StateReason, 360),
      updatedAt: toIso(item.StateUpdatedTimestamp),
    }];
  });
}

function unpackBackups(page) {
  return (page.BackupJobs ?? []).flatMap((item) => {
    const id = clean(item.BackupJobId);
    if (!id) return [];
    return [{
      id,
      resourceType: clean(item.ResourceType),
      resourceName: clean(item.ResourceName),
      state: clean(item.State) || 'FAILED',
      createdAt: toIso(item.CreationDate),
      message: clean(item.StatusMessage, 360),
    }];
  });
}

export async function getOverview({ env = process.env, now = new Date(), clients, timeoutMs = DEADLINE_MS } = {}) {
  const region = env.AWS_REGION?.trim() || 'eu-central-1';
  const generatedAt = new Date(now).toISOString();
  if (env.AWS_PROMPTER_MODE !== 'live') return demoOverview(region, generatedAt);

  const ownedClients = clients ? null : createClients(region, env.AWS_PROFILE?.trim());
  const { ec2, cloudwatch, backup } = clients ?? ownedClients;
  const errors = {};
  const truncated = {};

  try {
    const [instances, alarms, backups] = await Promise.all([
      readPages(
        (NextToken, abortSignal) => ec2.send(new DescribeInstancesCommand({ MaxResults: PAGE_SIZE, NextToken }), { abortSignal }),
        unpackInstances,
        timeoutMs,
      ),
      readPages(
        (NextToken, abortSignal) => cloudwatch.send(new DescribeAlarmsCommand({
          AlarmTypes: ['MetricAlarm', 'CompositeAlarm'],
          StateValue: 'ALARM',
          MaxRecords: PAGE_SIZE,
          NextToken,
        }), { abortSignal }),
        unpackAlarms,
        timeoutMs,
      ),
      readPages(
        (NextToken, abortSignal) => backup.send(new ListBackupJobsCommand({
          ByState: 'FAILED',
          ByCreatedAfter: new Date(Date.parse(generatedAt) - BACKUP_WINDOW_MS),
          MaxResults: PAGE_SIZE,
          NextToken,
        }), { abortSignal }),
        unpackBackups,
        timeoutMs,
      ),
    ]);

    for (const [key, result] of Object.entries({ instances, alarms, backups })) {
      if (result.error) errors[key] = describeError(key, result.error);
      if (result.truncated) truncated[key] = true;
    }

    return {
      mode: 'live',
      region,
      generatedAt,
      instances: instances.items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
      alarms: alarms.items.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.name.localeCompare(b.name)),
      backups: backups.items.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.id.localeCompare(b.id)),
      errors,
      truncated,
    };
  } finally {
    if (ownedClients) Object.values(ownedClients).forEach((client) => client.destroy());
  }
}
