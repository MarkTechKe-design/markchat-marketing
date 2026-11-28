import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  resolveSurfaceNavigation,
  surfaceConfigFromEnv,
  validateSurfaceConfig,
} from '../src/shared/surface-navigation.mjs';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/surface-navigation.json', import.meta.url), 'utf8')
);
const ids = ['core', 'control', 'cms'];
const labels = ['Core Workspace', 'Control Panel', 'Marketing CMS'];

for (const { name, hrefs, ...input } of fixture.cases) {
  test(name, () => {
    assert.deepEqual(
      resolveSurfaceNavigation(input),
      hrefs.map((href, index) => ({
        id: ids[index],
        label: labels[index],
        href,
        active: ids[index] === input.currentSurface,
      }))
    );
  });
}

test('invalid configuration is rejected without exposing its value', () => {
  for (const config of fixture.invalidConfigs) {
    const error = { message: 'Invalid administrator navigation configuration' };
    assert.throws(() => validateSurfaceConfig(config), error, JSON.stringify(config));
    assert.throws(
      () => resolveSurfaceNavigation({ currentUrl: '', currentSurface: 'cms', config }),
      error
    );
  }
});

test('marketing public environment retains the Core ingress and nondefault CP port', () => {
  const hrefs = (env) =>
    resolveSurfaceNavigation({
      currentUrl: 'http://127.0.0.1:4321/dashboard',
      currentSurface: 'cms',
      config: surfaceConfigFromEnv(env),
    }).map((link) => link.href);

  assert.deepEqual(
    hrefs({ PUBLIC_CORE_URL: 'http://localhost:8088', PUBLIC_CONTROL_PLANE_PORT: '4015' }),
    ['http://127.0.0.1:8088/app', 'http://127.0.0.1:4015/admin', 'http://127.0.0.1:4321/dashboard']
  );
  assert.equal(hrefs({})[0], 'http://127.0.0.1:3000/app');
});

test('operator settings override the public aliases without changing the customer API origin', () => {
  const config = surfaceConfigFromEnv({
    CORE_PUBLIC_URL: 'https://core.example/app',
    PUBLIC_CORE_URL: 'http://localhost:8088',
    CONTROL_PLANE_PUBLIC_URL: 'https://app.example/_cp/admin',
    PUBLIC_CONTROL_PLANE_URL: 'https://api.example',
    MARKETING_CMS_PUBLIC_URL: 'https://marketing.example',
    PUBLIC_MARKETING_URL: 'https://public.example',
    CONTROL_PLANE_PORT: '4015',
    PUBLIC_CONTROL_PLANE_PORT: '5000',
  });
  const links = resolveSurfaceNavigation({
    currentUrl: 'https://app.example/_cms/dashboard/',
    currentSurface: 'cms',
    config,
  });
  assert.deepEqual(
    links.map((link) => link.href),
    [
      'https://core.example/app',
      'https://app.example/_cp/admin',
      'https://marketing.example/dashboard',
    ]
  );
  assert.equal(config.controlPlanePort, 4015);
});
