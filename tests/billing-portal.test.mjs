/**
 * MarkChat Batch 9: Paystack Billing Portal & Payment Return Verification Tests
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const marketingRoot = path.resolve(__dirname, '..');

describe('Batch 9: Paystack Billing Portal & Payment Return Integration', () => {
  const billingPagePath = path.join(marketingRoot, 'src', 'pages', 'billing.astro');
  const returnPagePath = path.join(marketingRoot, 'src', 'pages', 'billing', 'return.astro');

  test('Billing portal and return pages exist in pages tree', () => {
    assert.ok(fs.existsSync(billingPagePath), 'billing.astro must exist');
    assert.ok(fs.existsSync(returnPagePath), 'billing/return.astro must exist');
  });

  test('Billing portal renders plan choices, payment methods, and API integration', () => {
    const src = fs.readFileSync(billingPagePath, 'utf8');
    const html = fs.readFileSync(path.join(marketingRoot, 'dist', 'billing', 'index.html'), 'utf8');

    // Inspect the rendered choices so generating them from a shared list retains coverage.
    assert.match(html, /name="planSelect"\s+value="starter"/, 'Must include starter plan option');
    assert.match(html, /name="planSelect"\s+value="growth"/, 'Must include growth plan option');
    assert.match(html, /name="planSelect"\s+value="scale"/, 'Must include scale plan option');
    const checkedPlans = [...html.matchAll(/<input\b[^>]*name="planSelect"[^>]*>/g)].filter(
      ([input]) => /\schecked(?:\s|>|=)/.test(input)
    );
    assert.equal(checkedPlans.length, 1, 'Exactly one plan is initially checked');

    // Payment methods
    assert.match(src, /value="mpesa"/, 'Must include M-Pesa option');
    assert.match(src, /value="card"/, 'Must include Card option');
    assert.match(src, /id="billingPhone"/, 'Must include phone input for M-Pesa');

    // API integration
    assert.match(src, /\/api\/v1\/billing\/checkout/, 'Must dispatch to /api/v1/billing/checkout');
    assert.match(src, /billing\/return/, 'Must configure return callback URL');
  });

  test('rendered billing pages preserve branding, safe initial launch, and independently visible progress steps', () => {
    const billing = fs.readFileSync(
      path.join(marketingRoot, 'dist', 'billing', 'index.html'),
      'utf8'
    );
    const returned = fs.readFileSync(
      path.join(marketingRoot, 'dist', 'billing', 'return', 'index.html'),
      'utf8'
    );
    for (const html of [billing, returned]) {
      assert.match(html, /\/brand\/markchat-logo\.png/);
      assert.match(html, /\/brand\/markchat-logo-dark\.png/);
      assert.match(html, /id="main-content"/);
      assert.match(html, /name="robots" content="noindex, nofollow"/);
    }
    assert.match(billing, /lg:grid-cols-12/);
    assert.match(billing, /lg:col-span-7/);
    assert.match(billing, /lg:col-span-5 lg:sticky/);
    for (const id of ['payment', 'entitlements', 'workspace'])
      assert.match(returned, new RegExp('id="step-' + id + '"'));
    const launch = returned.match(/<a\b[^>]*id="launch-workspace-btn"[^>]*>/)?.[0];
    assert.ok(launch);
    assert.doesNotMatch(launch, /\shref=/);
    assert.match(launch, /aria-disabled="true"/);
    assert.match(returned, /id="state-reconciliation"/);
  });

  test('Growth and Scale ingress denial redirects pre-select tier and show upgrade context', () => {
    const src = fs.readFileSync(billingPagePath, 'utf8');
    assert.ok(src.includes("intent.get('plan')"));
    assert.ok(src.includes("['starter', 'growth', 'scale'].includes(chosenPlan)"));
    assert.ok(src.includes('if (radio) radio.checked = true'));
    assert.ok(src.includes("chosenPlan === 'growth' || chosenPlan === 'scale'"));
    assert.ok(src.includes('billing-upgrade-context'));
    assert.ok(src.includes('Upgrade to '));
  });

  test('registration payment return uses server gates and authenticated session exchange', () => {
    const src = fs.readFileSync(returnPagePath, 'utf8');
    assert.ok(src.includes('readPendingRegistrationPayment()'));
    assert.ok(src.includes('registrationPaymentRequired(statusData.paymentRequirements)'));
    assert.ok(src.includes("statusData.status === 'completed'"));
    assert.ok(src.includes("statusData.status === 'failed'"));
    assert.match(
      src,
      /\bexchangeRegistrationSession\(\s*apiUrl,\s*registration,\s*fetcher\s*,?\s*\)/,
      'Session exchange must use the bounded verification fetcher'
    );
    assert.ok(src.includes('persistCustomerSession(handoff.token)'));
    assert.ok(src.includes('readCustomerSession()'));
    assert.ok(src.includes('continue-registration-payment'));
    assert.ok(src.includes('subscriptionSettlement(tx, reference!)'));
    assert.ok(!src.includes('launchBtn.href = tx.ssoUrl'));
  });

  test('Payment return page verifies reference and facilitates Chatwoot launch', () => {
    const src = fs.readFileSync(returnPagePath, 'utf8');

    // Query parameters
    assert.match(src, /urlParams\.get\(['"]reference['"]\)/, 'Must extract reference from URL');
    assert.match(src, /urlParams\.get\(['"]trxref['"]\)/, 'Must extract trxref from URL');

    // Verification endpoint
    assert.match(src, /\/api\/v1\/billing\/status\//, 'Must query status endpoint');

    // Success and handoff
    assert.match(src, /id="state-success"/, 'Must include success receipt state');
    assert.match(src, /id="launch-workspace-btn"/, 'Must include button to launch workspace');
    assert.match(src, /id="state-failed"/, 'Must include failed transaction state');
  });

  test('signup payment return discovers lost references and offers only server-authorized recovery', () => {
    const src = fs.readFileSync(returnPagePath, 'utf8');
    assert.match(
      src,
      /\bgetRegistrationPaymentProgress\(\s*apiUrl,\s*registration,\s*required,\s*\{\s*fetcher\s*,?\s*\}\s*,?\s*\)/,
      'Payment progress must use the bounded verification fetcher'
    );
    assert.ok(src.includes('prepareRegistrationPayment(apiUrl, registration, required,'));
    assert.ok(src.includes("progress.kind === 'retry'"));
    assert.ok(src.includes("progress.kind === 'connection_retry'"));
    assert.ok(src.includes("allowRetry: nextAction === 'retry'"));
    assert.ok(src.includes('else if (registration)'));
    assert.match(
      src,
      /\brecoverRegistrationPaymentReference\(\s*apiUrl,\s*registration,\s*reference,\s*\{\s*fetcher\s*,?\s*\}\s*,?\s*\)/,
      'Reference recovery must use the bounded verification fetcher'
    );
    assert.ok(!src.includes('startRegistrationCheckout('));
    assert.ok(!src.includes('savePendingRegistrationPayment('));
    assert.ok(!src.includes('required === pending?.purpose'));
  });
});

test('customer billing has working section targets, live prices and guarded actions', () => {
  const html = fs.readFileSync(path.join(marketingRoot, 'dist/billing/index.html'), 'utf8');
  for (const id of ['subscription-summary-card','billing-methods','billing-plans','billing-history','billing-pending-payment']) {
    assert.ok(html.includes('href="#'+id+'"'));
    assert.equal(html.split('id="'+id+'"').length,2);
  }
  assert.match(html, /id="billing-withdraw"/);
  assert.doesNotMatch(html, /Super Admin approval|KES (1,500|3,500|5,000)/);
});

test('workspace details stay in billing while provider callbacks retain the return page', () => {
  const html = fs.readFileSync(path.join(marketingRoot, 'dist/billing/index.html'), 'utf8');
  const src = fs.readFileSync(path.join(marketingRoot, 'src/pages/billing.astro'), 'utf8');
  assert.match(html, /<dialog[^>]*id="billing-payment-details"[^>]*aria-labelledby="payment-details-heading"/);
  assert.match(html, /<button[^>]*aria-controls="billing-payment-details"[^>]*id="billing-pending-receipt"/);
  assert.match(src, /showDetails\(entry.reference\)/);
  assert.match(src, /showDetails\(pendingCheckout.reference\)/);
  assert.doesNotMatch(src, /receiptLink.href|link.href = '\/billing\/return/);
  assert.match(src, /callbackUrl: .*\/billing\/return/);
});
