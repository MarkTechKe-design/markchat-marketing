import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessAudit, hydrateLock, missingIntegrity } from '../scripts/sec01-security.mjs';

const report = (severity) => ({
  auditReportVersion: 2,
  vulnerabilities: severity ? { example: { severity } } : {},
  metadata: {
    vulnerabilities: {
      info: 0,
      low: 0,
      moderate: 0,
      high: 0,
      critical: 0,
      ...(severity ? { [severity]: 1 } : {}),
      total: Number(Boolean(severity)),
    },
  },
});
const lock = () => ({
  lockfileVersion: 3,
  packages: {
    '': {},
    'node_modules/example': { version: '1.2.3' },
    'node_modules/example/node_modules/bundled': { version: '1.0.0', inBundle: true },
  },
});
const integrity = 'sha512-' + Buffer.alloc(64).toString('base64');
const lookup = async (name, version) => ({
  name,
  version,
  dist: { tarball: 'https://registry.npmjs.org/example/-/example-1.2.3.tgz', integrity },
});

test('complete audit counts block high and critical without suppressing low findings', () => {
  assert.equal(assessAudit(report(), 0).blocked, false);
  assert.equal(assessAudit(report('moderate'), 0).moderate, 1);
  assert.equal(assessAudit(report('high'), 1).blocked, true);
  assert.equal(assessAudit(report('critical'), 1).blocked, true);
});

test('missing, mismatched, malformed or failed audit evidence fails closed', () => {
  assert.throws(() => assessAudit({ error: { code: 'EAI_AGAIN' } }, 1));
  assert.throws(() => assessAudit(report('high'), 0));
  assert.throws(() => assessAudit(report(), 1));
  const broken = report('low');
  broken.metadata.vulnerabilities.total = 0;
  assert.throws(() => assessAudit(broken, 0));
});

test('hydrate preserves exact versions and does not rewrite bundled dependencies', async () => {
  const initial = lock();
  const hydrated = await hydrateLock(initial, lookup);
  assert.deepEqual(missingIntegrity(initial), ['node_modules/example']);
  assert.deepEqual(missingIntegrity(hydrated), []);
  assert.equal(hydrated.packages['node_modules/example'].version, '1.2.3');
  assert.deepEqual(
    hydrated.packages['node_modules/example/node_modules/bundled'],
    initial.packages['node_modules/example/node_modules/bundled']
  );
  assert.equal(initial.packages['node_modules/example'].integrity, undefined);
});

test('foreign registry, changed version or inconsistent integrity cannot be written', async () => {
  await assert.rejects(
    hydrateLock(lock(), async (name, version) => ({
      ...(await lookup(name, version)),
      version: '9.9.9',
    }))
  );
  await assert.rejects(
    hydrateLock(lock(), async (name, version) => ({
      name,
      version,
      dist: { integrity, tarball: 'https://evil.example/example.tgz' },
    }))
  );
  const changed = lock();
  changed.packages['node_modules/example'].integrity =
    'sha512-' + Buffer.alloc(64, 1).toString('base64');
  await assert.rejects(hydrateLock(changed, lookup));
});
