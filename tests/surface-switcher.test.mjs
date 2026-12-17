import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  getCmsLoginDestination,
  initializeCmsDashboard,
  normalizeDashboardPath,
} from '../src/lib/cms-navigation.ts';

class Element {
  attributes = new Map();
  children = [];
  hidden = true;

  constructor(tagName, attributes = {}) {
    this.tagName = tagName.toUpperCase();
    Object.entries(attributes).forEach(([name, value]) => this.setAttribute(name, value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  replaceChildren(...children) {
    this.children = children;
  }
}

const testToken = 'mc_cms_' + 'a'.repeat(64);
function initialize(url, { token = testToken, cookie = '', config = {} } = {}) {
  const shell = new Element('main');
  const nav = new Element('nav');
  nav.dataset = config;
  const logout = new Element('a', { href: '/dashboard/login?logout=1' });
  const form = new Element('form', { action: '/dashboard/homepage?tab=hero' });
  const core = new Element('a', { href: '/app' });
  const external = new Element('a', { href: 'https://marketing.example/dashboard' });
  const mounted = new Element('a', { href: '/_cms/dashboard/pricing' });
  const unrelated = new Element('a', { href: '/dashboard-guide' });
  const page = {
    cookie,
    createElement: (tag) => new Element(tag),
    querySelector(selector) {
      if (selector === '.dashboard-shell') return shell;
      assert.equal(selector, '[data-cms-surface-switcher]');
      return nav;
    },
    querySelectorAll(selector) {
      assert.equal(selector, 'a[href],form[action]');
      return [logout, form, core, external, mounted, unrelated];
    },
  };
  let redirect;
  const location = new URL(url);
  location.assign = (href) => {
    redirect = href;
  };
  const sessionStorage = {
    removeItem(key) {
      assert.equal(key, 'markchat_admin_token');
      token = null;
    },
    getItem(key) {
      assert.equal(key, 'markchat_admin_token');
      return token;
    },
  };

  const original = globalThis.fetch;
  const requests = [];
  try {
    globalThis.fetch = async (path, options) => {
      requests.push({ path, options });
      return Response.json({ authenticated: true });
    };
    initializeCmsDashboard(page, location, sessionStorage);
  } finally {
    globalThis.fetch = original;
  }
  return { nav, logout, form, core, external, mounted, unrelated, shell, requests, get redirect() { return redirect; } };
}

function assertSwitcher(nav, hrefs) {
  assert.equal(nav.hidden, false);
  assert.deepEqual(
    nav.children.map((link) => [
      link.tagName,
      link.textContent,
      link.getAttribute('href'),
      link.getAttribute('aria-current'),
    ]),
    [
      ['A', 'Core Workspace', hrefs[0], null],
      ['A', 'Control Panel', hrefs[1], null],
      ['A', 'Marketing CMS', hrefs[2], 'page'],
    ]
  );
}

test('the dashboard shell owns exactly one hidden switcher enhanced from browser location', () => {
  const shell = readFileSync(
    new URL('../src/components/dashboard/DashboardShell.astro', import.meta.url),
    'utf8'
  );
  const switcher = readFileSync(
    new URL('../src/components/dashboard/SurfaceSwitcher.astro', import.meta.url),
    'utf8'
  );
  const layout = readFileSync(
    new URL('../src/layouts/DashboardLayout.astro', import.meta.url),
    'utf8'
  );
  assert.equal(shell.match(/<SurfaceSwitcher\s*\/>/g)?.length, 1);
  assert.match(switcher, /<nav\b[\s\S]*?data-cms-surface-switcher[\s\S]*?hidden/);
  assert.doesNotMatch(switcher, /Astro\.url|import\.meta\.env\.DEV/);
  const frontmatter = switcher.split('---')[1];
  for (const key of [
    'CORE_PUBLIC_URL',
    'CONTROL_PLANE_PUBLIC_URL',
    'MARKETING_CMS_PUBLIC_URL',
    'CONTROL_PLANE_PORT',
  ]) {
    assert.ok(
      frontmatter.includes('import.meta.env.' + key),
      key + ' is read during static rendering'
    );
  }
  assert.match(
    layout,
    /initializeCmsDashboard\(document, window\.location, window\.sessionStorage\)/
  );
});

test('CMS renders three labeled links from the actual loopback location and explicit Core ingress', () => {
  const { nav, logout, redirect } = initialize(
    'http://127.0.0.1:4321/dashboard/pricing/?coreUrl=https://untrusted.example',
    { config: { coreUrl: 'http://localhost:8088', controlPlaneUrl: 'http://localhost:4015/admin' } }
  );
  assertSwitcher(nav, [
    'http://127.0.0.1:8088/app',
    'http://127.0.0.1:4015/admin',
    'http://127.0.0.1:4321/dashboard',
  ]);
  assert.equal(logout.getAttribute('href'), '/dashboard/login?logout=1');
  assert.equal(redirect, undefined);
});

test('CMS preserves the mount for navigation and logout without rewriting other surfaces', () => {
  const { nav, logout, form, core, external, mounted, unrelated } = initialize(
    'https://app.example/_cms/dashboard/pricing/'
  );
  assertSwitcher(nav, ['/app', '/_cp/admin', '/_cms/dashboard']);
  assert.equal(logout.getAttribute('href'), '/_cms/dashboard/login?logout=1');
  assert.equal(form.getAttribute('action'), '/_cms/dashboard/homepage?tab=hero');
  assert.equal(core.getAttribute('href'), '/app');
  assert.equal(external.getAttribute('href'), 'https://marketing.example/dashboard');
  assert.equal(mounted.getAttribute('href'), '/_cms/dashboard/pricing');
  assert.equal(unrelated.getAttribute('href'), '/dashboard-guide');
});

test('explicit native or mounted switcher destinations stay exact', () => {
  const { nav } = initialize('https://app.example/_cms/dashboard/', {
    config: {
      coreUrl: 'https://workspace.example/app',
      controlPlaneUrl: 'https://control.example/_cp',
      marketingCmsUrl: 'https://marketing.example/dashboard',
    },
  });
  assertSwitcher(nav, [
    'https://workspace.example/app',
    'https://control.example/_cp/admin',
    'https://marketing.example/dashboard',
  ]);
});

test('invalid switcher config leaves the bar hidden without affecting CMS navigation', () => {
  const { nav, logout, redirect } = initialize('https://app.example/_cms/dashboard/', {
    config: { controlPlaneUrl: 'javascript:alert(1)' },
  });
  assert.equal(nav.hidden, true);
  assert.deepEqual(nav.children, []);
  assert.equal(logout.getAttribute('href'), '/_cms/dashboard/login?logout=1');
  assert.equal(redirect, undefined);
});

test('missing CMS session redirects to mounted login with only the requested pathname', () => {
  const { nav, redirect } = initialize(
    'https://app.example/_cms/dashboard/pricing/?draft=private-query#private-note',
    {
      token: null,
      cookie: 'unrelated=cp-session',
    }
  );
  assert.equal(nav.hidden, true);
  assert.deepEqual(nav.children, []);
  const login = new URL(redirect, 'https://app.example');
  assert.equal(login.pathname, '/_cms/dashboard/login');
  assert.equal(login.searchParams.get('redirect'), '/_cms/dashboard/pricing/');
  assert.doesNotMatch(redirect, /private-query|private-note/);
});

test('CMS login preserves redirects within its entry and blocks paths that leave the dashboard', () => {
  assert.equal(
    getCmsLoginDestination('/dashboard/pricing/?tab=plans#tiers', '/_cms/dashboard/login/'),
    '/_cms/dashboard/pricing/?tab=plans#tiers'
  );
  assert.equal(
    getCmsLoginDestination('/_cms/dashboardMain?source=legacy', '/dashboard/login'),
    '/dashboardMain?source=legacy'
  );
  for (const invalid of [
    '//untrusted.example/dashboard',
    '/dashboard/../app',
    '/_cms/dashboard/%2e%2e/_cp/admin',
    '/_cms/dashboard/%252e%252e/_cp/admin',
    '/dashboard/%2f%2funtrusted.example',
    '/dashboard/\\..\\_cp/admin',
    '/dashboard/login?logout=1',
    '/dashboard-login',
  ]) {
    assert.equal(getCmsLoginDestination(invalid, '/_cms/dashboard/login'), '/_cms/dashboard');
  }
});

test('desktop and mobile active paths normalize the visible CMS mount, slash and legacy aliases', () => {
  assert.equal(normalizeDashboardPath('/_cms/dashboard/'), '/dashboard');
  assert.equal(normalizeDashboardPath('/dashboard/blog/'), '/dashboard/blog');
  assert.equal(normalizeDashboardPath('/_cms/dashboard/blogManage/'), '/dashboard/blog');
  assert.equal(normalizeDashboardPath('/dashboardMain'), '/dashboard');
});

test('direct legacy dashboard rejects cookie-only access and verifies its session before display', async () => {
  const url = 'http://localhost:4321/dashboardMain?source=legacy';
  const missingSession = initialize(url, { token: null });
  assert.equal(missingSession.nav.hidden, true);
  const login = new URL(missingSession.redirect, url);
  assert.equal(login.pathname, '/dashboard/login');
  assert.equal(login.searchParams.get('redirect'), '/dashboardMain');

  const cookieOnly = initialize(url, { token: null, cookie: 'markchat_admin_token=existing' });
  assert.equal(cookieOnly.redirect, missingSession.redirect);
  assert.equal(cookieOnly.requests.length, 0);
  assert.equal(cookieOnly.shell.hidden, true);
  const existingSession = initialize(url);
  assert.equal(existingSession.shell.inert, true);
  assert.equal(existingSession.requests.length, 1);
  const [{ path, options }] = existingSession.requests;
  assert.equal(path, '/_cms/api/admin/cms/session');
  assert.equal(options.headers.Authorization, 'Bearer ' + testToken);
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(existingSession.shell.hidden, false);
  assert.equal(existingSession.shell.inert, false);
  assertSwitcher(existingSession.nav, [
    'http://localhost:3000/app',
    'http://localhost:5000/admin',
    'http://localhost:4321/dashboard',
  ]);
  assert.equal(existingSession.redirect, undefined);
});
