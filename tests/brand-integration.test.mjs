import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import brand from '../src/shared/brand-manifest.json' with { type: 'json' };

const { logoLight, logoDark, icon, icon512, favicon32, favicon } = brand.assets;
const readPage = (file) => readFileSync(`dist/${file}`, 'utf8');
const pages = () =>
  readdirSync('dist', { recursive: true }).filter((file) => file.endsWith('.html'));
const tags = (html, tag) =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))].map(([value]) => value);
const attr = (tag, name) => tag?.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

function assertImage(html, asset, context) {
  const image = tags(html, 'img').find((candidate) => attr(candidate, 'src') === asset.path);
  assert.ok(image, `${context} must render ${asset.path}`);
  assert.equal(attr(image, 'width'), String(asset.width), context);
  assert.equal(attr(image, 'height'), String(asset.height), context);
  assert.match(attr(image, 'class'), /\bobject-contain\b/, context);
  return attr(image, 'class').split(/\s+/);
}

function assertWordmark(html, context) {
  const light = assertImage(html, logoLight, context);
  const dark = assertImage(html, logoDark, context);
  assert.ok(light.includes('block') && light.includes('dark:hidden'), `${context} light theme`);
  assert.ok(dark.includes('hidden') && dark.includes('dark:block'), `${context} dark theme`);
}

function metadata(html, property) {
  return attr(
    tags(html, 'meta').find((tag) => attr(tag, 'property') === property),
    'content'
  );
}

function logoLink(html, className) {
  return [...html.matchAll(/<a\b([^>]*)>[\s\S]*?<\/a>/g)].find(([, opening]) =>
    attr(opening, 'class')?.split(/\s+/).includes(className)
  )?.[0];
}

test('the site builds and emits the approved artwork bytes and PNG geometry', () => {
  assert.equal(logoLight.path, '/brand/markchat-logo.png');
  assert.equal(logoDark.path, '/brand/markchat-logo-dark.png');
  assert.equal(icon.path, '/apple-touch-icon.png');
  for (const { path, sha256, width, height } of Object.values(brand.assets)) {
    for (const directory of ['public', 'dist']) {
      const bytes = readFileSync(`${directory}${path}`);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, path);
      if (width) {
        assert.equal(bytes.readUInt32BE(16), width, path);
        assert.equal(bytes.readUInt32BE(20), height, path);
      }
    }
  }
  for (const directory of ['public', 'dist']) {
    const legacy = readFileSync(`${directory}/images/og-image.png`);
    assert.equal(createHash('sha256').update(legacy).digest('hex'), icon512.sha256);
  }
});

test('public, customer auth, billing, CMS, and error pages ship theme-aware wordmarks and canonical head icons', () => {
  for (const file of [
    'index.html',
    'login/index.html',
    'register/index.html',
    'forgot-password/index.html',
    'reset-password/index.html',
    'auth/callback/index.html',
    'billing/index.html',
    'billing/return/index.html',
    'dashboard/index.html',
    'dashboard/login/index.html',
    '403/index.html',
    '404.html',
    '500.html',
  ]) {
    const html = readPage(file);
    assertWordmark(html, file);
    const links = tags(html, 'link');
    for (const asset of [favicon32, favicon, icon]) {
      assert.ok(
        links.some((link) => attr(link, 'href')?.split('?')[0] === asset.path),
        `${file} must link to ${asset.path}`
      );
    }
    assert.equal(
      links.some((link) => attr(link, 'rel') === 'manifest'),
      file === 'dashboard/index.html',
      file
    );
  }
  const webmanifest = JSON.parse(readFileSync('dist/site.webmanifest', 'utf8'));
  assert.equal(webmanifest.name, 'MarkChat CMS Admin');
  for (const { src, sizes } of webmanifest.icons) {
    const asset = Object.values(brand.assets).find(({ path }) => path === src);
    assert.ok(asset, `Manifest icon ${src} must be approved artwork`);
    assert.equal(sizes, `${asset.width}x${asset.height}`);
  }
});

test('the CMS sidebar, mobile drawer, top bar, and sign-in use approved marks', () => {
  const dashboard = readPage('dashboard/index.html');
  const sidebar = logoLink(dashboard, 'sidebar-logo');
  assert.ok(sidebar, 'Missing CMS sidebar home link');
  assertWordmark(sidebar, 'expanded desktop sidebar');
  assertImage(sidebar, icon, 'collapsed desktop sidebar');
  const drawer = logoLink(dashboard, 'mobile-nav-logo');
  assert.ok(drawer, 'Missing CMS drawer home link');
  assertWordmark(drawer, 'mobile drawer');
  const topBar = logoLink(dashboard, 'top-nav-logo');
  assert.ok(topBar, 'Missing CMS top bar home link');
  assertImage(topBar, icon, 'CMS top bar');
  for (const link of [sidebar, drawer, topBar]) {
    assert.equal(attr(link.split('>')[0], 'href'), '/dashboard');
    assert.match(attr(link.split('>')[0], 'aria-label'), /MarkChat CMS/);
  }
  const login = readPage('dashboard/login/index.html');
  assertWordmark(login, 'CMS sign-in');
  assert.doesNotMatch(login, /M18 32V18L24\.5 26L31 18V32/);
});

test('social previews use the official square by default and preserve article artwork', () => {
  const home = readPage('index.html');
  const defaultImage = new URL(metadata(home, 'og:image'));
  assert.equal(defaultImage.pathname, icon512.path);
  assert.equal(metadata(home, 'twitter:image'), defaultImage.href);
  assert.equal(metadata(home, 'twitter:card'), 'summary');
  const slug = 'whatsapp-cloud-api-kenya';
  const article = readPage(`blog/${slug}/index.html`);
  assert.equal(new URL(metadata(article, 'og:image')).pathname, '/images/blog/virex-2-launch.webp');
  assert.equal(metadata(article, 'twitter:card'), 'summary_large_image');
  assert.equal(metadata(article, 'twitter:image'), metadata(article, 'og:image'));
});

test('legal links point to the full paths and legacy routes render the same published policies', () => {
  const auth = readPage('register/index.html');
  for (const [legacy, canonical] of Object.entries(brand.links)) {
    const alias = readPage(`${legacy}/index.html`);
    const policy = readPage(`${canonical.slice(1)}/index.html`);
    const content = (html) => html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(content(policy), `${canonical} must render the legal document`);
    assert.equal(content(policy), content(alias), `${canonical} and /${legacy} differ`);
    assert.ok(
      tags(auth, 'a').some((link) => attr(link, 'href') === canonical),
      canonical
    );
  }
});

test('the built site has no substitute brand M, missing favicon, or upstream product name in customer copy', () => {
  const files = pages();
  assert.ok(files.length > 20, 'Build the website before scanning it');
  for (const file of files) {
    const html = readPage(file);
    assert.doesNotMatch(html, /(?:href|src)="\/(?:favicon|logo)\.svg(?:["?])/, file);
    assert.doesNotMatch(html, />\s*M\s*<\/span>\s*MarkChat\s*</, file);
    let content = html
      .replace(/<!--[^]*?-->/g, '')
      .replace(/<(script|style)\b[^>]*>[^]*?<\/\1>/g, '');
    if (file.replace(/\\/g, '/') === 'docs/website-live-chat/index.html') {
      assert.match(content, /\bwindow\.chatwootSDK\./);
      assert.match(content, /'chatwoot:ready'/);
      assert.match(content, /\bwindow\.\$chatwoot\./);
      content = content.replace(/<code\b[^>]*>[^]*?<\/code>/g, (sample) =>
        sample.replace(/\bwindow\.(?:chatwootSDK|\$chatwoot)\.|'chatwoot:ready'/g, '')
      );
    }
    const upstreamName = content.match(/\bChatwoot\b/i);
    assert.equal(upstreamName?.[0], undefined, `${file} exposes the Chatwoot product name`);
  }
  const examples = ['index.html', 'features/index.html', 'integrations/index.html'];
  for (const file of examples) assertImage(readPage(file), icon, `product preview in ${file}`);
});
