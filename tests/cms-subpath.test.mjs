import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const api = fs.readFileSync('src/lib/cms-api.ts', 'utf8');
const attributes = fs.readFileSync('.gitattributes', 'utf8');

test('CMS API retains Bearer authorization with same-origin /_cms base when mounted', () => {
  assert.match(api, /window\.location\.pathname\.startsWith\('\/_cms\/dashboard'/);
  assert.match(api, /\? '\/_cms'/);
  assert.match(api, /Authorization:\s*`Bearer \$\{getAdminToken\(\)\}`/);
  assert.match(api, /PUBLIC_BRIDGE_API_URL/);
});

test('LF checkout rules cover JavaScript, Astro, JSON, SQL and shell scripts', () => {
  for (const ext of ['sh', 'js', 'mjs', 'ts', 'astro', 'json', 'sql']) {
    assert.ok(attributes.includes(`*.${ext} text eol=lf`));
  }
});

test('CMS login uses a verified session token and allows only local dashboard redirects', () => {
  const login = fs.readFileSync('src/pages/dashboard/login.astro', 'utf8');
  assert.match(
    login,
    /cmsMountPrefix\(window\.location\.pathname\) \|\| form\?\.dataset\.bridgeApiUrl/
  );
  assert.match(login, /<form\s+id="cms-login-form"\s+method="post"/);
  assert.match(login, /const token = data\.token/);
  assert.match(login, /typeof token !== 'string'/);
  assert.match(login, /getCmsLoginDestination\(\s*urlParams\.get\('redirect'\)/);
  assert.match(login, /window\.location\.assign\(destination\)/);
  assert.match(login, /sessionStorage\.removeItem\('markchat_admin_token'\)/);
  assert.match(login, /sessionStorage\.setItem\('markchat_admin_token', token\)/);
  assert.ok(!login.includes('data.token || entered'));
});
