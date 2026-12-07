import { resolveAstroCli } from './resolve-astro-cli.mjs';
/** Native M-Pesa UI checks. Every API/payment/SSO response is an isolated fixture. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

let playwright;
try {
  playwright = await import('playwright');
} catch {
  playwright = createRequire(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/package.json')(
    'playwright'
  );
}
const base = process.env.DARAJA_TEST_URL || 'http://127.0.0.1:4323';
const browser = await playwright.chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
  args: ['--no-sandbox'],
});
let preview;
let passed = 0;
const catalog = [
  { id: 'starter', priceKesCents: 150000, maxAgents: 3, maxInboxes: 2 },
  { id: 'growth', priceKesCents: 350000, maxAgents: 10, maxInboxes: 5 },
  { id: 'scale', priceKesCents: 500000, maxAgents: 25, maxInboxes: null },
];
const envelope = (data) => ({ success: true, data });

async function fixture({
  mode = 'billing',
  purpose = 'subscription',
  hosted = false,
  existing = false,
  mobile = false,
  dark = false,
  outcome = 'pending',
  statusCode = 200,
  bothGates = false,
} = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1365, height: 900 },
    colorScheme: dark ? 'dark' : 'light',
  });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  let created = existing;
  let paid = false;
  let currentOutcome = outcome;
  let activePurpose = purpose;
  let checkoutProvider = hosted ? 'paystack' : 'daraja';
  const payment = () => ({
    provider: checkoutProvider,
    reference: 'native-reference-1',
    purpose: activePurpose,
    planId: 'growth',
    billingCycle: 'monthly',
    paymentMethod: 'mpesa',
    status: paid
      ? 'success'
      : ['cancelled', 'competing'].includes(currentOutcome)
        ? 'abandoned'
        : ['timeout', 'failed'].includes(currentOutcome)
          ? 'failed'
          : 'pending',
    stkStatus: paid || currentOutcome === 'competing' ? 'success' : currentOutcome,
    amountKesCents: activePurpose === 'subscription' ? 350000 : 8200,
    currency: 'KES',
    authorizationUrl:
      checkoutProvider === 'paystack' && !paid ? 'https://checkout.paystack.com/fixture' : null,
    retryAllowed: ['cancelled', 'timeout', 'failed'].includes(currentOutcome),
    requiresReconciliation: currentOutcome === 'competing',
    reconciliationReason: currentOutcome === 'competing' ? 'competing_payment' : null,
    checkoutRequestId: 'ws_CO_fixture',
  });
  await context.addInitScript(
    ({ mode, dark, existing, purpose }) => {
      if (dark) {
        localStorage.setItem('theme', 'dark');
      }
      if (mode === 'registration') {
        if (!sessionStorage.getItem('fixture_initialized')) {
          sessionStorage.setItem('fixture_initialized', 'true');
          if (existing)
            sessionStorage.setItem(
              'markchat_verification_pending',
              JSON.stringify({
                registrationId: 'registration-1',
                reference: 'native-reference-1',
                purpose,
                amountKesCents: purpose === 'subscription' ? 350000 : 8200,
                createdAt: Date.now(),
              })
            );
          sessionStorage.setItem(
            'markchat_registration_session',
            JSON.stringify({
              registrationId: 'registration-1',
              verificationToken: 'registration-proof',
              sessionToken: 'session-proof',
              redirectTarget: '/billing?plan=growth',
              createdAt: Date.now(),
            })
          );
        }
      } else {
        localStorage.setItem('markchat_cp_token', 'customer-proof');
        sessionStorage.setItem('markchat_cp_token', 'customer-proof');
      }
    },
    { mode, dark, existing, purpose }
  );
  page.on('pageerror', (error) => errors.push(error.message));
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/v1/')) {
      if (url.origin === new URL(base).origin) return route.continue();
      if (['https://checkout.paystack.com', 'https://app.markchat.co.ke'].includes(url.origin))
        return route.fulfill({ contentType: 'text/html', body: '<h1>Payment fixture</h1>' });
      return route.abort();
    }
    const headers = {
      'access-control-allow-origin': new URL(base).origin,
      'access-control-allow-headers':
        'Content-Type,Authorization,Idempotency-Key,X-Registration-Id',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    requests.push({
      path: url.pathname,
      method: request.method(),
      headers: request.headers(),
      body: request.postDataJSON(),
    });
    let body;
    let code = 200;
    if (url.pathname === '/api/v1/billing/plans') body = { success: true, plans: catalog };
    else if (url.pathname === '/api/v1/billing/subscription')
      body = {
        success: true,
        tenant: { id: 'tenant-1', name: 'Example Workspace', chatwootAccountId: 42 },
        subscription: {
          planId: 'growth',
          status: 'trialing',
          billingCycle: 'monthly',
          currentPeriodEnd: null,
        },
        plan: { id: 'growth', name: 'Growth' },
        entitlements: { accessAllowed: true, coreSyncStatus: 'synced', trialInfo: null },
        capabilities: { canCheckout: true, canChangePlan: true, billingCycles: ['monthly'] },
      };
    else if (url.pathname === '/api/v1/billing/checkout/pending')
      body = { success: true, checkout: created ? payment() : null };
    else if (url.pathname === '/api/v1/billing/checkout' || url.pathname.endsWith('-checkout')) {
      const payload = request.postDataJSON();
      if (mode === 'registration') {
        assert.equal(payload.paymentMethod, 'mpesa');
        if (payload.phone !== undefined) assert.match(payload.phone, /^\+254[17]\d{8}$/);
        checkoutProvider = !hosted && payload.phone ? 'daraja' : 'paystack';
      }
      if (bothGates && url.pathname.endsWith('/subscription-checkout')) {
        activePurpose = 'subscription';
        paid = false;
      }
      created = true;
      body =
        mode === 'billing'
          ? { success: true, ...payment() }
          : { success: true, checkout: payment() };
    } else if (url.pathname.startsWith('/api/v1/billing/status/')) {
      assert.equal(
        request.headers().authorization,
        mode === 'registration' ? 'Bearer registration-proof' : 'Bearer customer-proof'
      );
      assert.equal(
        request.headers()['x-registration-id'],
        mode === 'registration' ? 'registration-1' : undefined
      );
      if (currentOutcome === 'success') paid = true;
      code = statusCode;
      body =
        code === 200
          ? {
              success: true,
              transaction: {
                ...payment(),
                paymentConfirmed: paid,
                entitlementsSynced: paid,
                entitlements: { accessAllowed: paid, coreSyncStatus: paid ? 'synced' : 'pending' },
              },
            }
          : { success: false, code: 'FORBIDDEN' };
    } else if (url.pathname === '/api/v1/registration/options')
      body = envelope({
        trialHours: purpose === 'subscription' ? 0 : 720,
        verificationRequired: purpose === 'account_verification',
        verificationAmountKesCents: 8200,
        otp: { channel: 'email', expiresInSeconds: 600, resendAfterSeconds: 60 },
      });
    else if (url.pathname.includes('/registration/registration-1/payments'))
      body = envelope(
        created &&
          (!url.searchParams.has('purpose') || url.searchParams.get('purpose') === activePurpose)
          ? payment()
          : null
      );
    else if (url.pathname === '/api/v1/registration/registration-1')
      body = envelope({
        status: paid && (!bothGates || activePurpose === 'subscription') ? 'completed' : 'pending',
        tenantId: 'tenant-1',
        paymentRequirements: {
          subscription: bothGates
            ? activePurpose !== 'subscription' || !paid
            : purpose === 'subscription' && !paid,
          verification: activePurpose === 'account_verification' && !paid,
        },
      });
    else if (url.pathname === '/api/v1/registration/registration-1/session')
      body = envelope({
        token: 'new-customer-token',
        ssoUrl: 'https://app.markchat.co.ke/app/accounts/42/dashboard',
      });
    else if (url.pathname === '/api/v1/auth/sso')
      body = { success: true, url: 'https://app.markchat.co.ke/app/accounts/42/dashboard' };
    else {
      code = 500;
      body = { success: false, message: 'Unexpected fixture route' };
    }
    return route.fulfill({
      status: code,
      headers,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  return {
    context,
    page,
    requests,
    errors,
    setOutcome: (value) => {
      currentOutcome = value;
    },
  };
}

async function finish(f, label) {
  assert.deepEqual(f.errors, []);
  if (process.env.DARAJA_SCREENSHOT_DIR) {
    await f.page.evaluate(() =>
      Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => {})))
    );
    mkdirSync(process.env.DARAJA_SCREENSHOT_DIR, { recursive: true });
    await f.page.screenshot({
      path: path.join(process.env.DARAJA_SCREENSHOT_DIR, `daraja-${passed + 1}.png`),
      fullPage: true,
    });
  }
  await f.context.close();
  passed++;
  console.log('PASS ' + label);
}
async function launchBilling(f) {
  await f.page.goto(base + '/billing');
  await f.page.waitForFunction(() => !document.getElementById('billing-checkout-btn').disabled);
  await f.page.locator('#billingPhone').fill('0712345678');
  await f.page.locator('#billing-checkout-btn').click();
}

try {
  if (!process.env.DARAJA_TEST_URL) {
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once('error', reject);
      probe.listen(4323, '127.0.0.1', resolve);
    });
    await new Promise((resolve) => probe.close(resolve));
    preview = spawn(
      process.execPath,
      [resolveAstroCli(), 'preview', '--host', '127.0.0.1', '--port', '4323'],
      { stdio: 'ignore' }
    );
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        if ((await fetch(base)).ok) break;
      } catch {
        /* waiting for owned preview */
      }
      await delay(100);
    }
  }
  {
    const f = await fixture({ mobile: true });
    await launchBilling(f);
    await f.page.locator('#billing-stk-payment').waitFor({ state: 'visible', timeout: 4000 });
    assert.match(await f.page.locator('#billing-stk-title').textContent(), /check your phone/i);
    assert.equal(new URL(f.page.url()).pathname, '/billing');
    assert.equal(await f.page.locator('#billing-stk-payment').getAttribute('role'), 'status');
    assert.equal(
      await f.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true
    );
    await f.page.reload();
    await f.page.locator('#billing-stk-payment').waitFor({ state: 'visible' });
    assert.equal(
      f.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/checkout')).length,
      1
    );
    await finish(
      f,
      'native billing stays on page, polls, fits mobile and resumes without another charge'
    );
  }
  for (const outcome of ['success', 'cancelled', 'timeout', 'failed']) {
    const f = await fixture({ outcome, dark: true });
    await launchBilling(f);
    const title =
      outcome === 'success'
        ? 'received'
        : outcome === 'cancelled'
          ? 'cancelled'
          : outcome === 'timeout'
            ? 'timed out'
            : 'not completed';
    await f.page.waitForFunction(
      (text) =>
        document.getElementById('billing-stk-title')?.textContent.toLowerCase().includes(text),
      title
    );
    assert.equal(
      f.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/checkout')).length,
      1
    );
    await finish(f, 'native billing exposes ' + outcome + ' honestly in dark mode');
  }
  {
    const f = await fixture({ hosted: true });
    await launchBilling(f);
    await f.page.waitForURL('https://checkout.paystack.com/fixture');
    assert.equal(f.requests.filter((r) => r.path.includes('/billing/status/')).length, 0);
    await finish(f, 'Paystack hosted fallback remains a validated redirect');
  }
  for (const purpose of ['account_verification', 'subscription']) {
    const f = await fixture({ mode: 'registration', purpose });
    await f.page.goto(base + '/register');
    await f.page.locator('#registerPhone').fill('0712 345 678');
    const checkoutRequest = f.page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('-checkout')
    );
    await f.page.locator('#resume-registration').click();
    assert.deepEqual((await checkoutRequest).postDataJSON(), {
      paymentMethod: 'mpesa',
      phone: '+254712345678',
    });
    await f.page.locator('#registration-stk-payment').waitFor({ state: 'visible' });
    assert.match(
      await f.page.locator('#registration-stk-title').textContent(),
      /check your phone/i
    );
    await f.page.reload();
    await f.page.locator('#registration-stk-payment').waitFor({ state: 'visible' });
    f.setOutcome('success');
    await f.page.waitForURL('https://app.markchat.co.ke/app/accounts/42/dashboard');
    assert.equal(f.requests.filter((r) => r.path.endsWith('-checkout')).length, 1);
    assert.equal(f.requests.filter((r) => r.path.endsWith('/session')).length, 1);
    assert.equal(f.requests.filter((r) => r.path.endsWith('/auth/login')).length, 0);
    await f.page.goto(base + '/register');
    assert.deepEqual(
      await f.page.evaluate(() => [
        localStorage.getItem('markchat_cp_token'),
        sessionStorage.getItem('markchat_cp_token'),
      ]),
      ['new-customer-token', 'new-customer-token']
    );
    await finish(
      f,
      'native registration ' + purpose + ' resumes and completes one verified session exchange'
    );
  }
  {
    const f = await fixture({ statusCode: 403 });
    await launchBilling(f);
    await f.page.locator('#billing-error-box').waitFor({ state: 'visible' });
    assert.equal(f.requests.filter((r) => r.path.includes('/billing/status/')).length, 1);
    assert.equal(
      f.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/checkout')).length,
      1
    );
    await finish(f, 'denied status access holds the attempt and stops polling');
  }
  {
    const f = await fixture({
      mode: 'registration',
      purpose: 'account_verification',
      bothGates: true,
    });
    await f.page.goto(base + '/register');
    await f.page.locator('#registerPhone').fill('0712 345 678');
    const checkoutRequest = f.page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('-checkout')
    );
    await f.page.locator('#resume-registration').click();
    assert.deepEqual((await checkoutRequest).postDataJSON(), {
      paymentMethod: 'mpesa',
      phone: '+254712345678',
    });
    await f.page.locator('#registration-stk-payment').waitFor({ state: 'visible' });
    f.setOutcome('success');
    await f.page.locator('#registration-next-payment').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      f.requests.filter((r) => r.path.endsWith('-checkout')).length,
      1,
      'The next payment gate must wait for an explicit click'
    );
    assert.match(
      await f.page.locator('#registration-stk-message').textContent(),
      /support.*refund/i
    );
    await f.page.locator('#registration-next-payment').click();
    await f.page.waitForURL('https://app.markchat.co.ke/app/accounts/42/dashboard');
    assert.equal(f.requests.filter((r) => r.path.endsWith('/subscription-checkout')).length, 1);
    assert.equal(f.requests.filter((r) => r.path.endsWith('/session')).length, 1);
    await finish(
      f,
      'native verification requires explicit next-gate consent and explains manual refund handling'
    );
  }
  {
    const f = await fixture({ existing: true, dark: true });
    await f.page.goto(base + '/billing/return?reference=native-reference-1');
    await f.page.waitForFunction(() =>
      document.getElementById('pending-title')?.textContent.includes('Check your phone')
    );
    assert.equal(await f.page.locator('#retry-status-btn').isDisabled(), true);
    f.setOutcome('success');
    await f.page.waitForFunction(
      () =>
        document.getElementById('launch-workspace-btn')?.getAttribute('aria-disabled') === 'false'
    );
    assert.equal(f.requests.filter((r) => r.path.endsWith('/checkout')).length, 0);
    await finish(
      f,
      'native receipt waits for confirmed payment and entitlement synchronization before launch'
    );
  }
  {
    const f = await fixture({ mode: 'registration', existing: true });
    await f.page.goto(base + '/billing/return?reference=native-reference-1');
    await f.page.waitForFunction(() =>
      document.getElementById('pending-title')?.textContent.includes('Check your phone')
    );
    f.setOutcome('success');
    await f.page.waitForFunction(
      () =>
        document.getElementById('launch-workspace-btn')?.getAttribute('aria-disabled') === 'false'
    );
    assert.equal(f.requests.filter((r) => r.path.endsWith('-checkout')).length, 0);
    assert.equal(f.requests.filter((r) => r.path.endsWith('/session')).length, 1);
    await finish(
      f,
      'native registration receipt recovers scoped state and exchanges the session once'
    );
  }
  {
    const f = await fixture({
      mode: 'registration',
      purpose: 'subscription',
      existing: true,
      outcome: 'cancelled',
    });
    await f.page.goto(base + '/register');
    await f.page.locator('#registration-stk-payment').waitFor({ state: 'visible', timeout: 4000 });
    assert.match(await f.page.locator('#registration-stk-title').textContent(), /cancelled/i);
    await f.page.locator('#retry-registration-payment').waitFor({ state: 'visible' });
    assert.equal(f.requests.filter((r) => r.path.endsWith('-checkout')).length, 0);
    await finish(
      f,
      'reloaded cancelled registration keeps its receipt and requires an explicit retry'
    );
  }
  {
    const f = await fixture({ outcome: 'competing' });
    await launchBilling(f);
    await f.page.waitForFunction(() =>
      document.getElementById('billing-stk-title')?.textContent.includes('needs review')
    );
    const intent = await f.page.evaluate(() =>
      sessionStorage.getItem('markchat_billing_checkout_intent')
    );
    assert.ok(intent, 'A reconciliation receipt must retain its recovery intent');
    await f.page.locator('#billing-stk-receipt').click();
    await f.page.waitForFunction(() =>
      document.getElementById('pending-title')?.textContent.includes('needs review')
    );
    assert.equal(
      await f.page.locator('#launch-workspace-btn').getAttribute('aria-disabled'),
      'true'
    );
    assert.equal(
      await f.page.evaluate(() => sessionStorage.getItem('markchat_billing_checkout_intent')),
      intent
    );
    assert.equal(
      f.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/checkout')).length,
      1
    );
    await finish(
      f,
      'late collected billing receipt retains reconciliation and cannot authorize another payment or launch'
    );
  }
  {
    const f = await fixture({ mode: 'registration', existing: true, outcome: 'competing' });
    await f.page.goto(base + '/register');
    await f.page.waitForFunction(() =>
      document.getElementById('registration-stk-title')?.textContent.includes('needs review')
    );
    assert.equal(await f.page.locator('#retry-registration-payment').isVisible(), false);
    await f.page.locator('#resume-registration').click();
    assert.equal(f.requests.filter((r) => r.path.endsWith('-checkout')).length, 0);
    await f.page.locator('#registration-stk-receipt').click();
    await f.page.waitForFunction(() =>
      document.getElementById('pending-title')?.textContent.includes('needs review')
    );
    assert.equal(
      await f.page.locator('#launch-workspace-btn').getAttribute('aria-disabled'),
      'true'
    );
    assert.equal(f.requests.filter((r) => r.path.endsWith('/session')).length, 0);
    await finish(
      f,
      'late collected registration receipt blocks retry and session launch until support review'
    );
  }
  for (const purpose of ['account_verification', 'subscription']) {
    const f = await fixture({ mode: 'registration', purpose });
    await f.page.goto(base + '/register');
    await f.page.locator('#resume-registration').click();
    await f.page.waitForURL('https://checkout.paystack.com/fixture');
    assert.deepEqual(f.requests.find((request) => request.path.endsWith('-checkout')).body, {
      paymentMethod: 'mpesa',
    });
    assert.equal(
      f.requests.filter((request) => request.path.includes('/billing/status/')).length,
      0
    );
    await finish(f, 'registration ' + purpose + ' with no phone retains hosted checkout');
  }
  {
    const f = await fixture({ mode: 'registration' });
    await f.page.goto(base + '/register');
    await f.page.locator('#registerPhone').fill('+255712345678');
    await f.page.locator('#resume-registration').click();
    await f.page.locator('#register-form-error').waitFor({ state: 'visible' });
    assert.match(await f.page.locator('#register-error-text').textContent(), /phone/i);
    assert.equal(f.requests.filter((request) => request.path.endsWith('-checkout')).length, 0);
    await finish(f, 'invalid registration payment phone cannot create a checkout');
  }
  console.log(`${passed}/${passed} Daraja browser checks passed.`);
} finally {
  await browser.close();
  preview?.kill();
}
