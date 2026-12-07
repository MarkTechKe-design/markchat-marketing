import { resolveAstroCli } from '../scripts/resolve-astro-cli.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getSiteOrigin } from '../src/config/site-origin.ts';

test('site metadata accepts an explicit HTTPS or exact loopback origin', () => {
  for (const [configured, expected] of [
    [undefined, 'https://markchat.co.ke'],
    ['', 'https://markchat.co.ke'],
    ['HTTPS://Preview.Example.com:443/', 'https://preview.example.com'],
    ['https://preview.example.com:8443', 'https://preview.example.com:8443'],
    ['http://localhost:4321', 'http://localhost:4321'],
    ['http://127.0.0.1:4321/', 'http://127.0.0.1:4321'],
    ['http://[::1]:4321', 'http://[::1]:4321'],
  ]) {
    assert.equal(getSiteOrigin(configured), expected);
  }
});

test('site metadata rejects unsafe origins without reporting the input', () => {
  for (const configured of [
    'http://markchat.co.ke',
    'https://preview.example.com/path',
    'https://preview.example.com?brand=wrong',
    'https://preview.example.com#fragment',
    'https://user:sample-secret@preview.example.com',
    'https://preview.example.com\\@another.example.com',
    'https://preview.example.com\n',
    'https://preview.example.com:0443',
    'https://preview.example.com:65536',
    'https://preview.example.com.',
    'https://preview.service.internal',
    'https://127.1',
    'http://2130706433',
    'http://0177.0.0.1',
    'https://10.10.10.10',
  ]) {
    assert.throws(() => getSiteOrigin(configured), {
      message: 'SITE_URL must be an HTTPS origin or an explicit loopback development origin',
    });
  }
});

test('Astro build mode selects the configured site origin and honors deployment overrides', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'markchat-site-origin-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const dependencies = fileURLToPath(new URL('../node_modules', import.meta.url));
  const astroCli = resolveAstroCli();
  const configUrl = new URL('../astro.config.mjs', import.meta.url).href;
  const env = { ...process.env };
  delete env.SITE_URL;
  delete env.NODE_ENV;
  symlinkSync(dependencies, path.join(directory, 'node_modules'), 'junction');
  mkdirSync(path.join(directory, 'src/pages'), { recursive: true });
  writeFileSync(
    path.join(directory, 'astro.config.mjs'),
    `import config from '${configUrl}';\nexport default { site: config.site };`
  );
  writeFileSync(
    path.join(directory, 'src/pages/index.astro'),
    '<link rel="canonical" href={new URL("/", Astro.site).href} />'
  );
  writeFileSync(
    path.join(directory, '.env.staging'),
    'SITE_URL=HTTPS://Brand-Staging.Example.test:443/\n'
  );
  writeFileSync(
    path.join(directory, '.env.production'),
    'SITE_URL=https://production.example.test\n'
  );

  function build(mode, options = {}) {
    execFileSync(process.execPath, [astroCli, 'build', ...mode], {
      cwd: directory,
      env: { ...env, ASTRO_TELEMETRY_DISABLED: '1', ...options },
      timeout: 60_000,
    });
    return readFileSync(path.join(directory, 'dist/index.html'), 'utf8');
  }

  assert.match(build(['--mode', 'staging']), /href="https:\/\/brand-staging\.example\.test\/"/);
  assert.match(build(['--mode=staging']), /href="https:\/\/brand-staging\.example\.test\/"/);
  assert.match(
    build(['--mode=staging'], { SITE_URL: 'https://deployment.example.test' }),
    /href="https:\/\/deployment\.example\.test\/"/
  );
});
