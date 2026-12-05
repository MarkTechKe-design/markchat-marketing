import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVerificationLifetime } from '../src/lib/verification-lifetime.ts';
import { registrationRequest } from '../src/lib/registration-client.ts';

test('manual stop aborts waiting and prevents subsequent requests', async () => {
  const scope = createVerificationLifetime(1000);
  try {
    const waiting = scope.wait(500);
    scope.stop();
    await assert.rejects(waiting, { name: 'AbortError' });
    await assert.rejects(scope.fetcher('http://localhost:9'), { name: 'AbortError' });
  } finally {
    scope.stop();
  }
});

test('overall deadline bounds polling delay', async () => {
  const scope = createVerificationLifetime(20);
  try {
    await assert.rejects(scope.wait(1000), { name: 'TimeoutError' });
  } finally {
    scope.stop();
  }
});

test('stalled response body aborts instead of becoming empty success', async () => {
  const transport = async (_url, init) =>
    new Response(
      new ReadableStream({
        start(controller) {
          init.signal.addEventListener('abort', () => controller.error(init.signal.reason), {
            once: true,
          });
        },
      })
    );
  const scope = createVerificationLifetime(50, 500, transport);
  try {
    await assert.rejects(registrationRequest('http://localhost:9', '/status', {}, scope.fetcher), {
      name: 'TimeoutError',
    });
  } finally {
    scope.stop();
  }
});

test('malformed successful response does not become an empty result', async () => {
  await assert.rejects(
    registrationRequest('http://localhost:9', '/status', {}, async () => new Response('not json'))
  );
});

test('a new verification lifetime can recover after timeout', async () => {
  const first = createVerificationLifetime(10);
  try {
    await assert.rejects(first.wait(1000), { name: 'TimeoutError' });
  } finally {
    first.stop();
  }
  const next = createVerificationLifetime(1000, 500, async () =>
    Response.json({ success: true, data: { status: 'pending' } })
  );
  try {
    assert.deepEqual(await registrationRequest('http://localhost:9', '/status', {}, next.fetcher), {
      status: 'pending',
    });
  } finally {
    next.stop();
  }
});
