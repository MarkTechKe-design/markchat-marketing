import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  adminReplyMailto,
  kenyaPhone,
  parseLead,
  safeSourcePage,
  validEmail,
} from '../src/lib/server/edge-security.ts';
import { productGuide } from '../src/lib/server/marketing-truth.ts';
import { onRequestPost as submitLead } from '../functions/api/leads.ts';
import { onRequestPost as askAssistant } from '../functions/api/markcopilot.ts';

const validLead = () => ({
  name: 'Sample Customer',
  email: 'customer@example.co.ke',
  phone: '+254712345678',
  businessName: 'Example Retail',
  interest: 'Product demonstration',
  transcriptSummary: 'Customer asks about a demo.',
  sourcePage: '/features',
  startedAt: Date.now() - 3500,
  consent: true,
  website: '',
});
const request = (route, value, headers = {}) =>
  new Request('https://markchat.co.ke' + route, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://markchat.co.ke',
      'CF-Connecting-IP': '203.0.113.8',
      'Sec-Fetch-Site': 'same-origin',
      ...headers,
    },
    body: JSON.stringify(value),
  });
const RATE_HASH_SECRET = 'test-only-random-key-32-chars-long-0001';
const fakeD1 = (attempts = 1) => ({
  prepare: () => ({ bind: () => ({ first: async () => ({ attempts }) }) }),
});

test('edge lead validation rejects malformed content, injections and bots', () => {
  assert.equal(kenyaPhone('0712 345 678'), '+254712345678');
  assert.equal(kenyaPhone('254712345678'), '+254712345678');
  assert.equal(kenyaPhone('12345'), null);
  assert.equal(validEmail('a@example.co.ke\r\nBCC:evil@example.com'), null);
  assert.equal(validEmail('a%0A@example.co.ke'), null);
  assert.equal(safeSourcePage('//evil.test'), null);
  assert.equal(parseLead({ ...validLead(), consent: false }), null);
  assert.equal(parseLead({ ...validLead(), website: 'spam' }), null);
  assert.equal(parseLead({ ...validLead(), startedAt: Date.now() }), null);
  assert.equal(parseLead({ ...validLead(), email: 'bad\r\nCc: injected' }), null);
  assert.equal(parseLead({ ...validLead(), transcriptSummary: 'x'.repeat(2000) }), null);
  assert.ok(parseLead(validLead()));
  assert.equal(
    parseLead({ ...validLead(), monthlyVolume: '1,000 messages' })?.monthlyVolume,
    '1,000 messages'
  );
});

test('reply mailto URL encodes context and never admits header newlines', () => {
  const result = adminReplyMailto(validLead());
  assert.match(result, /^mailto:customer@example.co.ke\?/);
  assert.match(result, /subject=/);
  assert.ok(!result.includes('\r') && !result.includes('\n'));
  assert.throws(() => adminReplyMailto({ ...validLead(), email: 'bad\r\nBCC:evil@example.com' }));
});

test('public edge endpoints reject cross-site and unavailable rate-limit services', async () => {
  const crossOrigin = request('/api/leads', validLead(), { Origin: 'https://attacker.test' });
  assert.equal((await submitLead({ request: crossOrigin, env: {} })).status, 403);
  assert.equal(
    (await submitLead({ request: request('/api/leads', validLead()), env: {} })).status,
    503
  );
  assert.equal(
    (
      await askAssistant({
        request: request('/api/markcopilot', { question: 'What is M-Pesa?' }),
        env: { MARKCHAT_RATE_DB: fakeD1(100), RATE_HASH_SECRET },
      })
    ).status,
    429
  );
});

test('lead success is conditional on explicit persistence confirmation', async () => {
  const previousFetch = globalThis.fetch;
  const secret = 'mc_lead_' + 'a'.repeat(64);
  const id = '00000000-0000-4000-8000-000000000001';
  const key = '00000000-0000-4000-8000-000000000002';
  const env = {
    MARKCHAT_RATE_DB: fakeD1(),
    RATE_HASH_SECRET,
    CMS_API_BASE_URL: 'https://api.markchat.co.ke',
    CMS_SERVICE_TOKEN: secret,
  };
  const submit = (headers = { 'Idempotency-Key': key }) =>
    submitLead({ request: request('/api/leads', validLead(), headers), env });
  try {
    const calls = [];
    let receipt = { success: false };
    let status = 201;
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return Response.json(receipt, { status });
    };
    assert.equal((await submit({})).status, 400);
    assert.equal(calls.length, 0);
    for (const invalid of [
      { success: false }, { success: true }, { success: true, persisted: false, id, duplicate: false },
      { success: true, persisted: true, id: 'bad-id', duplicate: false },
      { success: true, persisted: true, id, duplicate: true },
    ]) {
      receipt = invalid;
      const failed = await submit();
      assert.equal(failed.status, 502);
      assert.equal((await failed.json()).success, false);
    }
    const { url, options } = calls[0];
    assert.equal(url, 'https://api.markchat.co.ke/api/internal/cms/leads');
    assert.equal(options.headers.Authorization, 'Bearer ' + secret);
    assert.equal(options.headers['Idempotency-Key'], key);
    assert.equal(options.redirect, 'error');
    assert.ok(!('adminReplyMailto' in JSON.parse(options.body)));
    receipt = { success: true, persisted: true, duplicate: false, id };
    const success = await submit();
    const json = await success.json();
    assert.equal(success.status, 201);
    assert.equal(json.id, id);
    assert.equal(json.persisted, true);
    status = 200;
    receipt = { ...receipt, duplicate: true };
    const retry = await submit();
    assert.equal(retry.status, 200);
    const recovered = await retry.json();
    assert.equal(recovered.duplicate, true);
    assert.equal(recovered.notificationSent, false);
    assert.equal(json.success, true);
    assert.equal(json.notificationSent, false);
    assert.ok(
      !('adminReplyMailto' in json),
      'Do not disclose admin reply payload in public response'
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('deterministic Product Guide never fabricates prices or claims fund custody', () => {
  const unknown = productGuide('Compare KES pricing plans', {
    plans: [],
    features: [],
    authoritative: false,
  });
  assert.match(unknown, /not available/i);
  assert.doesNotMatch(unknown, /KES 1,500|3,500|5,000/i);
  const published = productGuide('Compare KES pricing plans', {
    plans: [{ name: 'Example Plan', priceKes: 1999, features: [] }],
    features: [],
    authoritative: true,
  });
  assert.match(published, /KES 1,999/);
  assert.doesNotMatch(published, /escrow/i);
});

test('SMS buying and payment confirmation questions use verified guidance without querying the model', async (t) => {
  let modelCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { pathname } = new URL(url);
    if (pathname === '/api/v1/billing/plans') {
      return Response.json({ plans: [{ name: 'Starter', priceKes: 1500, features: [] }] });
    }
    if (pathname === '/v1/chat/completions') {
      modelCalls++;
      return Response.json({
        choices: [{ message: { content: 'Add credit to your MarkChat wallet to send SMS.' } }],
      });
    }
    throw new Error('Unexpected request: ' + pathname);
  });
  const env = {
    CONTROL_PLANE_API_URL: 'https://control.example.net',
    AI_API_KEY: 'test-token',
    AI_API_BASE_URL: 'https://assistant.example.net',
    MARKCHAT_RATE_DB: fakeD1(),
    RATE_HASH_SECRET,
  };
  const response = await askAssistant({
    request: request('/api/markcopilot', { question: 'How do I pay for SMS?' }),
    env,
  });
  const answer = await response.json();
  assert.equal(response.status, 200);
  assert.equal(answer.mode, 'guide');
  assert.match(answer.answer, /pay your SMS provider directly/);
  assert.doesNotMatch(answer.answer, /MarkChat wallet/);
  const payment = await askAssistant({
    request: request('/api/markcopilot', {
      question: 'Can I verify an M-Pesa payment from a confirmation SMS?',
    }),
    env,
  });
  assert.match((await payment.json()).answer, /M-Pesa STK Push and Paybill\/Till verification/);
  assert.equal(modelCalls, 0);
});

test('widget never interpolates user or AI messages into innerHTML or bundles secrets', () => {
  const widget = readFileSync('src/components/common/MarkcopilotWidget.astro', 'utf8');
  const lead = readFileSync('functions/api/leads.ts', 'utf8');
  const ai = readFileSync('functions/api/markcopilot.ts', 'utf8');
  assert.doesNotMatch(
    widget,
    /innerHTML|GEMINI_API_KEY|OPENAI_API_KEY|RESEND_API_KEY|CMS_SERVICE_TOKEN/
  );
  assert.match(widget, /\.textContent/);
  assert.match(widget, /Escape/);
  assert.match(widget, /75dvh/);
  assert.match(widget, /Product Guide/);
  assert.match(lead, /receipt\.success !== true/);
  assert.match(lead, /receipt\.persisted !== true/);
  assert.match(widget, /\.persisted !== true/);
  assert.match(widget, /'Idempotency-Key': leadAttempt\.id/);
  assert.match(ai, /productGuide/);
});
