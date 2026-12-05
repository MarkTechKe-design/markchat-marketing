import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGoogleOnboarding } from '../src/lib/registration-client.ts';
const now = 1700000000000;
const valid = {
  onboardingToken: 'a'.repeat(43),
  email: 'owner@gmail.com',
  fullName: 'Owner',
  requiresOtp: false,
  purpose: 'register',
  plan: 'growth',
  redirect: '/billing?plan=growth&interval=annual',
  createdAt: now,
};
test('Google onboarding preserves server profile, selected plan and OTP requirement', () => {
  assert.deepEqual(parseGoogleOnboarding(valid, now), valid);
  assert.equal(parseGoogleOnboarding({ ...valid, requiresOtp: true }, now).requiresOtp, true);
  assert.equal(parseGoogleOnboarding({ ...valid, purpose: 'link' }, now).purpose, 'link');
});
test('malformed, expired and unsafe onboarding metadata fail closed', () => {
  for (const patch of [
    { onboardingToken: 'invalid' },
    { requiresOtp: 'false' },
    { plan: 'enterprise' },
    { purpose: 'admin' },
    { createdAt: now - 900000 },
    { createdAt: now + 1 },
  ])
    assert.equal(parseGoogleOnboarding({ ...valid, ...patch }, now), null);
  assert.equal(
    parseGoogleOnboarding({ ...valid, redirect: 'https://evil.test' }, now).redirect,
    '/billing'
  );
});
