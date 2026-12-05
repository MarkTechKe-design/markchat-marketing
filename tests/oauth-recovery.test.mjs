import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oauthRecoveryMessage, googleRecoveryDestination } from '../src/lib/oauth-recovery.ts';

test('OAuth recovery distinguishes cancellation, outages, identity, expiry and restrictions', () => {
  const codes = [
    'access_denied',
    'GOOGLE_PROVIDER_UNAVAILABLE',
    'GOOGLE_ID_TOKEN_INVALID',
    'GOOGLE_HANDOFF_INVALID',
    'GOOGLE_ACCOUNT_RESTRICTED',
  ];
  assert.equal(new Set(codes.map(oauthRecoveryMessage)).size, codes.length);
  assert.ok(oauthRecoveryMessage('GOOGLE_ONBOARDING_INVALID').includes('saved payments'));
  assert.ok(!oauthRecoveryMessage('SECRET_PROVIDER_RESPONSE').includes('SECRET_PROVIDER_RESPONSE'));
});

test('billing-only handoffs ignore all alternative redirect destinations', () => {
  for (const redirect of ['/dashboard', '/app', 'https://evil.test', '/billing']) {
    assert.equal(
      googleRecoveryDestination({ sessionScope: 'billing', redirect }),
      '/billing?recovery=subscription'
    );
  }
  assert.equal(googleRecoveryDestination({ redirect: '/billing' }), null);
});
