import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  normalizeAboutContent,
  readPublishedAboutContent,
  isCompleteAboutContent,
} from '../src/lib/about-content.ts';
import { createAboutCmsHandler } from '../src/lib/server/about-cms.ts';

const ADMIN = '/api/admin/cms/about/settings';
const PUBLIC = '/api/public/about/settings';
const ORIGIN = 'https://markchat.co.ke';
const TOKEN = 'mc_cms_' + 'a'.repeat(64);
const CUSTOMER = 'test-only.customer.session';
const ACTOR = 'cms-admin-fixture';
const content = (title) => normalizeAboutContent({ hero: { title } });

// Test-only persistent repository: no production schema, session issuer or database is assumed.
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'markchat-about-cms-'));
  const path = join(directory, 'cms.sqlite');
  let db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE revisions (id INTEGER PRIMARY KEY, content TEXT NOT NULL);
    CREATE TABLE state (id INTEGER PRIMARY KEY CHECK (id = 1), draft INTEGER, published INTEGER);
    INSERT INTO state (id) VALUES (1);
    CREATE TABLE audit (revision INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL);
  `);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const revisionId = (id) => '00000000-0000-4000-8000-' + String(id).padStart(12, '0');
  const revision = (id) => {
    if (id == null) return null;
    const row = db.prepare('SELECT content FROM revisions WHERE id = ?').get(id);
    return { revision: revisionId(id), content: JSON.parse(row.content) };
  };
  const state = () => db.prepare('SELECT draft, published FROM state WHERE id = 1').get();
  const transaction = (work) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  const store = {
    readEditable: async () => revision(state().draft ?? state().published),
    readPublished: async () => revision(state().published),
    saveDraft: async (value, actor) =>
      transaction(() => {
        const id = db
          .prepare('INSERT INTO revisions (content) VALUES (?)')
          .run(JSON.stringify(value)).lastInsertRowid;
        db.prepare('UPDATE state SET draft = ? WHERE id = 1').run(id);
        db.prepare('INSERT INTO audit VALUES (?, ?, ?)').run(id, actor, 'draft');
        return revision(id);
      }),
    publishDraft: async (expected, actor) =>
      transaction(() => {
        const id = state().draft;
        if (id == null || revisionId(id) !== expected) return null;
        db.prepare('UPDATE state SET published = ?, draft = NULL WHERE id = 1').run(id);
        db.prepare('INSERT INTO audit VALUES (?, ?, ?)').run(id, actor, 'publish');
        return revision(id);
      }),
  };
  const handle = createAboutCmsHandler({
    store,
    allowedOrigins: [ORIGIN],
    verifyCmsBearer: async (token) => {
      if (token === TOKEN) return { id: ACTOR, role: 'cms-admin' };
      if (token === CUSTOMER) return { id: 'fixture-tenant', role: 'customer' };
      return null;
    },
  });
  const request = (path, method = 'GET', body, authorization = TOKEN, headers = {}) =>
    handle(
      new Request(ORIGIN + path, {
        method,
        headers: {
          ...(authorization ? { Authorization: 'Bearer ' + authorization } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
    );
  return {
    request,
    handle,
    restart: () => {
      db.close();
      db = new DatabaseSync(path);
    },
    audits: () => db.prepare('SELECT revision, actor, action FROM audit ORDER BY rowid').all(),
    failAudit: () =>
      db.exec(`CREATE TRIGGER reject_audit BEFORE INSERT ON audit
        BEGIN SELECT RAISE(ABORT, 'fixture audit failure'); END;`),
  };
}

test('About CMS rejects unauthorized sessions and disallowed origins', async (t) => {
  const { request, audits } = fixture(t);
  for (const [path, method, body] of [
    [ADMIN, 'GET', undefined],
    [ADMIN, 'POST', { content: content('Attempt') }],
    [ADMIN + '/publish', 'POST', { revision: '1' }],
  ]) {
    assert.equal((await request(path, method, body, '')).status, 401);
    assert.equal((await request(path, method, body, 'forged.test-only.session')).status, 401);
    assert.equal((await request(path, method, body, CUSTOMER)).status, 403);
    assert.equal(
      (await request(path, method, body, TOKEN, { Origin: 'https://evil.test' })).status,
      403
    );
  }
  assert.equal(audits().length, 0);
  assert.equal((await request(PUBLIC, 'GET', undefined, '')).status, 404);
  assert.equal((await request(PUBLIC, 'POST', {})).status, 405);
  assert.equal(await request('/api/unrelated'), null);
});

test('About CMS rejects malformed, oversized and non-plain-text writes', async (t) => {
  const { request, audits } = fixture(t);
  const baseline = content('Editorial test');
  for (const invalid of [
    { content: { hero: { title: 'Incomplete' } } },
    { content: { ...baseline, extra: 'Unknown' } },
    { content: baseline, status: 'published' },
    { content: { ...baseline, hero: { ...baseline.hero, title: '<script>bad</script>' } } },
    { content: { ...baseline, hero: { ...baseline.hero, title: 'bad\u0000text' } } },
    { content: { ...baseline, hero: { ...baseline.hero, title: 'x'.repeat(1201) } } },
    { content: { ...baseline, diagram: { ...baseline.diagram, channels: [] } } },
  ]) {
    assert.equal((await request(ADMIN, 'POST', invalid)).status, 400);
  }
  assert.equal(
    (await request(ADMIN, 'POST', { content: baseline }, TOKEN, { 'Content-Type': 'text/plain' }))
      .status,
    415
  );
  assert.equal((await request(ADMIN, 'POST', { content: 'x'.repeat(530_000) })).status, 413);
  assert.equal(audits().length, 0);
  assert.equal(isCompleteAboutContent(baseline), true);
  const invalidPublished = { status: 'published', content: { hero: { title: '<b>x</b>' } } };
  assert.equal(
    readPublishedAboutContent(invalidPublished).hero.title,
    normalizeAboutContent(null).hero.title
  );
  assert.throws(() => readPublishedAboutContent(invalidPublished, true));
  assert.throws(() => readPublishedAboutContent({ status: 'draft', content: baseline }, true));
  assert.deepEqual(
    readPublishedAboutContent({ status: 'published', content: baseline }, true),
    baseline
  );
});

test('About CMS persists exact revisions and keeps drafts private', async (t) => {
  const { request, restart, audits } = fixture(t);
  const seed = await (await request(ADMIN)).json();
  assert.deepEqual(seed.content, normalizeAboutContent(null));
  assert.equal(seed.revision, null);
  const first = await (await request(ADMIN, 'POST', { content: content('First draft') })).json();
  assert.equal(first.saved, true);
  restart();
  assert.equal((await (await request(ADMIN)).json()).content.hero.title, 'First draft');
  assert.equal((await request(PUBLIC, 'GET', undefined, '')).status, 404);

  const second = await (await request(ADMIN, 'POST', { content: content('Second draft') })).json();
  const stale = await request(ADMIN + '/publish', 'POST', { revision: first.revision });
  assert.equal(stale.status, 409);
  const published = await (
    await request(ADMIN + '/publish', 'POST', { revision: second.revision })
  ).json();
  assert.equal(published.published, true);
  restart();
  const result = await request(PUBLIC, 'GET', undefined, '');
  assert.equal(result.status, 200);
  assert.match(result.headers.get('Cache-Control'), /no-store/);
  assert.equal(readPublishedAboutContent(await result.json()).hero.title, 'Second draft');
  assert.equal((await (await request(ADMIN)).json()).content.hero.title, 'Second draft');
  await request(ADMIN, 'POST', { content: content('Unpublished third draft') });
  const stillPublished = await (await request(PUBLIC, 'GET', undefined, '')).json();
  assert.equal(readPublishedAboutContent(stillPublished).hero.title, 'Second draft');
  assert.deepEqual(
    audits().map(({ action }) => action),
    ['draft', 'draft', 'publish', 'draft']
  );
  assert.ok(audits().every(({ actor }) => actor === ACTOR));
});

test('About CMS rolls back writes when audit persistence fails', async (t) => {
  const { request, failAudit, restart, audits } = fixture(t);
  const saved = await (await request(ADMIN, 'POST', { content: content('Durable draft') })).json();
  failAudit();
  assert.equal((await request(ADMIN, 'POST', { content: content('Failed save') })).status, 503);
  const failedPublish = await request(ADMIN + '/publish', 'POST', { revision: saved.revision });
  assert.equal(failedPublish.status, 503);
  restart();
  assert.equal((await (await request(ADMIN)).json()).content.hero.title, 'Durable draft');
  assert.equal((await request(PUBLIC, 'GET', undefined, '')).status, 404);
  assert.equal(audits().length, 1);
});

test('About public SMS presentation leaves durable CMS edits and publish acknowledgements intact', async (t) => {
  const { request, restart } = fixture(t);
  const edited = content('A reviewed CMS headline');
  edited.promise.items[1].detail = 'Fund your SMS wallet with prepaid SMS bundles.';
  const saved = await (await request(ADMIN, 'POST', { content: edited })).json();
  assert.equal(saved.saved, true);
  assert.deepEqual(saved.content, edited);
  assert.deepEqual((await (await request(ADMIN)).json()).content, edited);
  const published = await (
    await request(ADMIN + '/publish', 'POST', { revision: saved.revision })
  ).json();
  assert.equal(published.published, true);
  assert.deepEqual(published.content, edited);
  restart();
  assert.deepEqual((await (await request(ADMIN)).json()).content, edited);
  const record = await (await request(PUBLIC, 'GET', undefined, '')).json();
  assert.deepEqual(record.content, edited);
  const presentation = readPublishedAboutContent(record, true);
  assert.equal(presentation.hero.title, 'A reviewed CMS headline');
  assert.match(presentation.promise.items[1].detail, /pay your provider directly/);
  assert.doesNotMatch(presentation.promise.items[1].detail, /SMS wallet|prepaid SMS bundles/);
});

test('About dashboard client uses the mounted bridge and rejects a mismatched save', async (t) => {
  const { request, handle, restart } = fixture(t);
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  globalThis.window = {
    location: { pathname: '/_cms/dashboard/about/' },
    sessionStorage: {
      getItem: (key) => (key === 'markchat_admin_token' ? TOKEN : null),
    },
  };
  let tamper = false;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input, ORIGIN);
    assert.equal(url.origin, ORIGIN);
    assert.ok(url.pathname.startsWith('/_cms/api/'));
    if (tamper && options?.method === 'POST') {
      return Response.json({ saved: true, content: content('Different content') });
    }
    const result = await handle(new Request(ORIGIN + url.pathname.slice(5), options));
    assert.ok(result);
    return result;
  };
  const { adminFetchAboutContent, updateAboutContent, fetchAboutContent } =
    await import('../src/lib/cms-api.ts');
  assert.deepEqual(await adminFetchAboutContent(), normalizeAboutContent(null));
  const edited = content('Browser client draft');
  assert.deepEqual(await updateAboutContent(edited), edited);
  restart();
  assert.deepEqual(await adminFetchAboutContent(), edited);
  assert.deepEqual(await fetchAboutContent(), normalizeAboutContent(null));
  const draft = await (await request(ADMIN)).json();
  assert.equal(
    (await request(ADMIN + '/publish', 'POST', { revision: draft.revision })).status,
    200
  );
  assert.deepEqual(await fetchAboutContent(), edited);
  tamper = true;
  await assert.rejects(() => updateAboutContent(edited), /acknowledged different content/);
});
