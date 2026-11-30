import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  DEFAULT_ABOUT_CONTENT,
  aboutFields,
  aboutFromFields,
  isCompleteAboutContent,
  normalizeAboutContent,
  readPublishedAboutContent,
} from '../src/lib/about-content.ts';

test('About content supports every field, safe partial fallback and draft rejection', () => {
  const defaults = normalizeAboutContent(null);
  const changed = normalizeAboutContent({
    hero: { title: 'A CMS headline' },
    promise: { items: [{ title: 'Changed promise', detail: '' }] },
  });
  assert.equal(changed.hero.title, 'A CMS headline');
  assert.equal(changed.hero.description, defaults.hero.description);
  assert.equal(changed.promise.items[0].title, 'Changed promise');
  assert.equal(changed.promise.items[0].detail, defaults.promise.items[0].detail);
  assert.equal(changed.promise.items.length, 3);
  assert.deepEqual(readPublishedAboutContent({ status: 'draft', content: changed }), defaults);
  assert.equal(
    readPublishedAboutContent({ status: 'published', content: changed }).hero.title,
    'A CMS headline'
  );
  const fields = new Map(aboutFields(defaults).map(({ path, value }) => [path, value]));
  assert.deepEqual(aboutFromFields(fields), defaults);
  fields.delete('hero.title');
  assert.throws(() => aboutFromFields(fields));
  assert.equal(isCompleteAboutContent(DEFAULT_ABOUT_CONTENT), true);
  assert.equal(isCompleteAboutContent({ hero: { title: 'Incomplete' } }), false);
});

test('About is scoped to the existing layout and canonical registration flow', () => {
  const page = readFileSync('src/pages/about.astro', 'utf8');
  const actions = readFileSync('src/components/sections/about/AboutActions.astro', 'utf8');
  const cms = readFileSync('src/lib/cms-api.ts', 'utf8');
  assert.match(page, /fetchAboutContent/);
  assert.match(page, /MarketingLayout/);
  assert.match(page, /AboutInbox/);
  assert.match(actions, /href="\/register"/);
  assert.match(actions, /href="\/pricing"/);
  assert.match(cms, /\/api\/public\/about\/settings/);
  assert.match(cms, /\/api\/admin\/cms\/about\/settings/);
  assert.match(cms, /result\.saved !== true/);
  assert.doesNotMatch(page, /client:load|framer-motion|gsap|set:html/);
});

test('About motion is progressive and respects reduced motion', () => {
  const css = readFileSync('src/styles/about.css', 'utf8');
  const motion = readFileSync('src/lib/about-motion.ts', 'utf8');
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(css, /translateY\(16px\)/);
  assert.match(css, /450ms cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  assert.doesNotMatch(css, /transition:\s*all|transition:\s*(?:height|margin|top)/);
  assert.match(motion, /new IntersectionObserver/);
  assert.match(motion, /astro:before-swap/);
  assert.match(motion, /window\.innerHeight/);
});

test('Built About page contains semantic sections, local governance and the inbox preview', () => {
  const output = 'dist/about/index.html';
  assert.ok(existsSync(output), 'Run npm run build before testing');
  const html = readFileSync(output, 'utf8');
  assert.match(html, /One inbox for every customer conversation/);
  assert.match(html, /Contact MarkChat/);
  assert.match(html, /Data Protection Act, 2019/);
  assert.match(html, /Customer Promise/);
  assert.match(html, /Illustrative workspace/);
  const main = html.match(/<main[^>]*id="main-content"[^>]*>[\s\S]*?<\/main>/)?.[0];
  assert.ok(main);
  const headings = [...main.matchAll(/<h([123])(?:\s|>)/g)].map((match) => Number(match[1]));
  assert.equal(headings[0], 1);
  assert.equal(headings.filter((level) => level === 1).length, 1);
  assert.ok(headings.filter((level) => level === 2).length >= 7);
  for (let i = 1; i < headings.length; i++) assert.ok(headings[i] <= headings[i - 1] + 1);
  assert.doesNotMatch(html, /Zero Payment Fraud|100% uptime|Kevin Otieno|Faith Mwangi/);
});
