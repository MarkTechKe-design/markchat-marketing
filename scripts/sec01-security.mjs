import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const severities = ['info', 'low', 'moderate', 'high', 'critical'];
const registry = 'https://registry.npmjs.org/';
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function assessAudit(report, status) {
  if (
    !object(report) ||
    report.error ||
    report.auditReportVersion !== 2 ||
    !object(report.vulnerabilities)
  ) {
    throw new Error('Missing or invalid npm audit report');
  }
  const counts = report.metadata?.vulnerabilities;
  if (!object(counts)) throw new Error('Missing audit counts');
  const observed = Object.fromEntries(severities.map((severity) => [severity, 0]));
  for (const entry of Object.values(report.vulnerabilities)) {
    if (!object(entry) || !severities.includes(entry.severity))
      throw new Error('Invalid advisory severity');
    observed[entry.severity]++;
  }
  const total = Object.values(observed).reduce((sum, count) => sum + count, 0);
  if (
    counts.total !== total ||
    severities.some((severity) => counts[severity] !== observed[severity])
  ) {
    throw new Error('Audit counts do not match the vulnerability entries');
  }
  const blocked = observed.high + observed.critical > 0;
  if (status !== Number(blocked)) throw new Error('Unexpected npm audit exit status');
  return { ...observed, total, blocked };
}

function packageName(path, entry) {
  const name = entry.name || path.split('node_modules/').at(-1);
  if (!/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(name)) throw new Error('Invalid package name');
  return name;
}

function validDist(dist) {
  if (!object(dist) || typeof dist.tarball !== 'string' || typeof dist.integrity !== 'string')
    return false;
  try {
    const url = new URL(dist.tarball);
    return (
      url.origin === new URL(registry).origin &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^sha512-[A-Za-z0-9+/]{86}==$/.test(dist.integrity)
    );
  } catch {
    return false;
  }
}

export function lockEntries(lock) {
  if (lock.lockfileVersion !== 3 || !object(lock.packages) || !object(lock.packages[''])) {
    throw new Error('Expected npm lockfile v3');
  }
  return Object.entries(lock.packages)
    .filter(([path, entry]) => path && !entry.inBundle)
    .map(([path, entry]) => {
      if (
        !path.startsWith('node_modules/') ||
        entry.link ||
        !/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(entry.version)
      ) {
        throw new Error('Unsupported non-registry lock entry: ' + path);
      }
      return { path, entry, name: packageName(path, entry) };
    });
}

export function missingIntegrity(lock) {
  return lockEntries(lock)
    .filter(({ entry }) => !validDist({ tarball: entry.resolved, integrity: entry.integrity }))
    .map(({ path }) => path);
}

export async function hydrateLock(lock, lookup, concurrency = 6) {
  const copy = structuredClone(lock);
  const rows = lockEntries(copy);
  const cache = new Map();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (;;) {
        const row = rows[cursor++];
        if (!row) return;
        const { entry, name, path } = row;
        const key = name + '@' + entry.version;
        if (!cache.has(key))
          cache.set(
            key,
            Promise.resolve().then(() => lookup(name, entry.version))
          );
        const metadata = await cache.get(key);
        if (
          metadata?.name !== name ||
          metadata.version !== entry.version ||
          !validDist(metadata.dist)
        ) {
          throw new Error('Unverified registry metadata: ' + key);
        }
        const { tarball, integrity } = metadata.dist;
        if (
          (entry.resolved && entry.resolved !== tarball) ||
          (entry.integrity && entry.integrity !== integrity)
        ) {
          throw new Error('Registry and lockfile disagree: ' + path);
        }
        entry.resolved = tarball;
        entry.integrity = integrity;
      }
    })
  );
  return copy;
}

async function registryLookup(name, version) {
  const response = await fetch(
    registry + encodeURIComponent(name) + '/' + encodeURIComponent(version),
    {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { Accept: 'application/json' },
    }
  );
  if (!response.ok)
    throw new Error(
      'Registry metadata request failed: ' + name + '@' + version + ' HTTP ' + response.status
    );
  return response.json();
}

function runAudits() {
  if (!process.env.npm_execpath) throw new Error('Invoke through npm run security:audit');
  const folder = mkdtempSync(join(tmpdir(), 'markchat-sec01-audit-'));
  let code = 0;
  for (const scope of ['full', 'production']) {
    const args = ['audit', '--json', '--audit-level=high', '--registry=' + registry];
    if (scope === 'production') args.push('--omit=dev');
    const run = spawnSync(process.execPath, [process.env.npm_execpath, ...args], {
      encoding: 'utf8',
      timeout: 180000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });
    writeFileSync(join(folder, scope + '.json'), run.stdout || '', { mode: 0o600 });
    writeFileSync(join(folder, scope + '.stderr'), run.stderr || '', { mode: 0o600 });
    try {
      if (run.error || run.signal) throw new Error('npm audit did not complete');
      const result = assessAudit(JSON.parse(run.stdout), run.status);
      console.log(scope, JSON.stringify(result));
      if (result.blocked) code = Math.max(code, 1);
    } catch (error) {
      console.error(scope, error.message);
      code = 2;
    }
  }
  console.log('Raw audit evidence: ' + folder);
  return code;
}

async function main() {
  const command = process.argv[2];
  if (command === 'audit') {
    const auditCode = runAudits();
    const missing = missingIntegrity(JSON.parse(readFileSync('package-lock.json', 'utf8')));
    console.log('Registry entries missing verifiable lock metadata: ' + missing.length);
    if (missing.length) console.error('SEC-01 lockfile integrity gate blocked');
    process.exitCode = Math.max(auditCode, Number(missing.length > 0));
  } else if (command === 'hydrate') {
    if (process.argv[3] !== '--write')
      throw new Error('Explicit --write required in an isolated security worktree');
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
    const result = await hydrateLock(lock, registryLookup);
    if (missingIntegrity(result).length) throw new Error('Incomplete registry metadata');
    const file = 'package-lock.json.sec01.tmp';
    writeFileSync(file, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
    renameSync(file, 'package-lock.json');
    console.log(
      'Verified registry metadata for ' +
        lockEntries(result).length +
        ' entries; versions unchanged'
    );
  } else {
    throw new Error('Expected audit or hydrate --write');
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error('SEC-01 blocked: ' + error.message);
    process.exitCode = 2;
  });
}
