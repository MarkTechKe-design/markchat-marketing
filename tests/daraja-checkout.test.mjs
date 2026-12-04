import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBillingCheckout } from '../src/lib/billing-state.ts';
import { resolveBillingCheckout } from '../src/lib/billing-client.ts';
import { startRegistrationCheckout } from '../src/lib/registration-client.ts';
import { prepareRegistrationPayment } from '../src/lib/registration-payment.ts';

const apiUrl = 'https://cp.example';
const registration = { registrationId: 'registration-1', verificationToken: 'registration-proof' };
const quote = { id: 'growth', billingCycle: 'monthly', amountKesCents: 350000 };
const nativeCheckout = (extra = {}) => ({
  provider: 'daraja',
  reference: 'native-reference-1',
  purpose: 'subscription',
  planId: 'growth',
  billingCycle: 'monthly',
  paymentMethod: 'mpesa',
  status: 'pending',
  stkStatus: 'pending',
  amountKesCents: 350000,
  currency: 'KES',
  authorizationUrl: null,
  retryAllowed: false,
  requiresReconciliation: false,
  reconciliationReason: null,
  checkoutRequestId: 'ws_CO_001',
  customerMessage: 'Provider content is not UI copy',
  ...extra,
});
const response = (data) => new Response(JSON.stringify({ success: true, ...data }));
const storage = () => {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
};

test('native billing checkout accepts the verified quote without a hosted destination', () => {
  const checkout = validateBillingCheckout(nativeCheckout(), quote);
  assert.equal(checkout.provider, 'daraja');
  assert.equal(checkout.authorizationUrl, null);
  assert.equal(checkout.reference, 'native-reference-1');
});

test('native billing resolution retains STK state instead of requiring a provider redirect', async () => {
  let initializations = 0;
  const result = await resolveBillingCheckout(null, async () => {
    initializations++;
    return nativeCheckout();
  });
  assert.equal(initializations, 1);
  assert.equal(result.native.provider, 'daraja');
  assert.equal(result.native.reference, 'native-reference-1');
  assert.equal(result.url, '/billing/return?reference=native-reference-1');
  const resumed = await resolveBillingCheckout(nativeCheckout(), async () => {
    throw new Error('An existing STK request must never initialize another charge');
  });
  assert.equal(resumed.native.reference, 'native-reference-1');
});

for (const purpose of ['subscription', 'account_verification']) {
  test(`native ${purpose} checkout validates the capability response without a hosted URL`, async () => {
    const checkout = await startRegistrationCheckout(
      apiUrl,
      registration,
      purpose,
      async (url, init) => {
        assert.equal(
          url,
          `${apiUrl}/api/v1/registration/registration-1/${purpose === 'subscription' ? 'subscription-checkout' : 'verification-checkout'}`
        );
        assert.equal(init.headers.Authorization, 'Bearer registration-proof');
        return response({
          checkout: nativeCheckout({
            purpose,
            amountKesCents: purpose === 'subscription' ? 350000 : 8200,
          }),
        });
      }
    );
    assert.equal(checkout.provider, 'daraja');
    assert.equal(checkout.authorizationUrl, null);
  });

  test(`pending native ${purpose} recovery reads the existing payment without another charge`, async () => {
    const store = storage();
    const progress = await prepareRegistrationPayment(apiUrl, registration, purpose, {
      storage: store,
      allowRetry: true,
      fetcher: async (url, init) => {
        assert.notEqual(init.method, 'POST');
        return response({
          data: nativeCheckout({
            purpose,
            amountKesCents: purpose === 'subscription' ? 350000 : 8200,
          }),
        });
      },
    });
    assert.equal(progress.kind, 'stk');
    assert.equal(progress.payment.reference, 'native-reference-1');
  });
}

const nativeHelpers = await import('../src/lib/daraja-checkout.ts');
const billingClient = await import('../src/lib/billing-client.ts');

test('registration status polling binds the reference and capability in headers, never in the URL', async () => {
  assert.equal(typeof billingClient.fetchDarajaPaymentStatus, 'function');
  const status = await billingClient.fetchDarajaPaymentStatus(
    apiUrl,
    nativeCheckout(),
    {
      registrationId: registration.registrationId,
      verificationToken: registration.verificationToken,
    },
    async (url, init) => {
      assert.equal(url, apiUrl + '/api/v1/billing/status/native-reference-1');
      assert.equal(init.headers.Authorization, 'Bearer registration-proof');
      assert.equal(init.headers['X-Registration-Id'], 'registration-1');
      assert.equal(init.method, 'GET');
      assert.equal(init.cache, 'no-store');
      return response({ transaction: nativeCheckout({ status: 'success', stkStatus: 'success' }) });
    }
  );
  assert.equal(status.status, 'success');
});

test('workspace status polling uses only the verified customer identity and rejects mismatched receipt evidence', async () => {
  assert.equal(typeof billingClient.fetchDarajaPaymentStatus, 'function');
  for (const change of [
    { reference: 'another-reference' },
    { amountKesCents: 8200 },
    { purpose: 'account_verification' },
    { currency: 'USD' },
    { provider: 'paystack' },
  ]) {
    await assert.rejects(
      billingClient.fetchDarajaPaymentStatus(
        apiUrl,
        nativeCheckout(),
        { customerToken: 'workspace-proof' },
        async (_url, init) => {
          assert.equal(init.headers.Authorization, 'Bearer workspace-proof');
          assert.equal(init.headers['X-Registration-Id'], undefined);
          return response({ transaction: nativeCheckout(change) });
        }
      ),
      /M-Pesa.*verified/
    );
  }
  let requests = 0;
  await assert.rejects(
    billingClient.fetchDarajaPaymentStatus(
      apiUrl,
      nativeCheckout(),
      { customerToken: '' },
      async () => {
        requests++;
        return response({ transaction: nativeCheckout() });
      }
    ),
    /sign in|authorization/i
  );
  assert.equal(requests, 0);
});

test('native polling stops at confirmed settlement and never initializes another payment', async () => {
  assert.equal(typeof nativeHelpers.pollDarajaPayment, 'function');
  const observations = [];
  let reads = 0;
  let waits = 0;
  const result = await nativeHelpers.pollDarajaPayment(
    async () => {
      reads++;
      return nativeCheckout(reads === 2 ? { status: 'success', stkStatus: 'success' } : {});
    },
    (payment) => observations.push(payment.status),
    {
      wait: async () => {
        waits++;
      },
    }
  );
  assert.deepEqual(observations, ['pending', 'success']);
  assert.equal(reads, 2);
  assert.equal(waits, 1);
  assert.equal(result.exhausted, false);
});

test('a polling deadline remains unresolved and cannot fabricate a provider timeout or payment success', async () => {
  assert.equal(typeof nativeHelpers.pollDarajaPayment, 'function');
  let reads = 0;
  const result = await nativeHelpers.pollDarajaPayment(
    async () => {
      reads++;
      return nativeCheckout({ stkStatus: 'success', requiresReconciliation: true });
    },
    () => {},
    { attempts: 3, wait: async () => {} }
  );
  assert.equal(reads, 3);
  assert.equal(result.exhausted, true);
  assert.equal(result.payment.status, 'pending');
  const copy = nativeHelpers.darajaPaymentMessage(result.payment, true);
  assert.match(copy.message, /check.*again|confirmation/i);
  assert.doesNotMatch(copy.title, /paid|received|timed out|failed/i);
});

test('native outcome text distinguishes provider cancellation, failure, timeout and pending reconciliation', () => {
  assert.equal(typeof nativeHelpers.darajaPaymentMessage, 'function');
  for (const [status, stkStatus, title] of [
    ['abandoned', 'cancelled', /cancelled/i],
    ['failed', 'timeout', /timed out/i],
    ['failed', 'failed', /not completed/i],
    ['success', 'success', /received/i],
  ]) {
    const copy = nativeHelpers.darajaPaymentMessage(
      nativeCheckout({
        status,
        stkStatus,
        retryAllowed: status !== 'success',
        customerMessage: '<script>unsafe</script>',
      })
    );
    assert.match(copy.title, title);
    assert.doesNotMatch(copy.message, /unsafe|script/);
  }
  assert.match(nativeHelpers.darajaPaymentMessage(nativeCheckout()).title, /check your phone/i);
  assert.match(
    nativeHelpers.darajaPaymentMessage(nativeCheckout({ requiresReconciliation: true })).message,
    /do not.*pay|do not.*payment/i
  );
});

test('authorization failure stops polling without clearing recovery evidence or retrying a charge', async () => {
  assert.equal(typeof nativeHelpers.pollDarajaPayment, 'function');
  let reads = 0;
  await assert.rejects(
    nativeHelpers.pollDarajaPayment(
      async () => {
        reads++;
        return billingClient.fetchDarajaPaymentStatus(
          apiUrl,
          nativeCheckout(),
          { customerToken: 'wrong-tenant' },
          async () =>
            new Response(JSON.stringify({ success: false, code: 'FORBIDDEN' }), { status: 403 })
        );
      },
      () => {},
      { wait: async () => {} }
    ),
    (error) => error.status === 403
  );
  assert.equal(reads, 1);
});

test('aborting a native poll prevents the next read and leaves its payment unresolved', async () => {
  assert.equal(typeof nativeHelpers.pollDarajaPayment, 'function');
  const controller = new AbortController();
  let reads = 0;
  await assert.rejects(
    nativeHelpers.pollDarajaPayment(
      async () => {
        reads++;
        return nativeCheckout();
      },
      () => {},
      {
        signal: controller.signal,
        wait: async () => {
          controller.abort();
        },
      }
    ),
    (error) => error.name === 'AbortError'
  );
  assert.equal(reads, 1);
});

test('a native terminal payment without retry permission never claims payment was confirmed', async () => {
  const progress = await prepareRegistrationPayment(apiUrl, registration, 'subscription', {
    storage: storage(),
    fetcher: async (_url, init) =>
      init.method === 'POST'
        ? response({
            checkout: nativeCheckout({
              status: 'failed',
              stkStatus: 'failed',
              retryAllowed: false,
            }),
          })
        : response({ data: null }),
  });
  assert.equal(progress.kind, 'waiting');
  assert.match(progress.message, /did not complete/i);
  assert.doesNotMatch(progress.message, /payment is confirmed/i);
});

test('native status requests retain their request timeout when a page-lifecycle abort signal is supplied', async (context) => {
  const timeout = new AbortController();
  const lifecycle = new AbortController();
  context.mock.method(AbortSignal, 'timeout', (milliseconds) => {
    assert.equal(milliseconds, 15000);
    return timeout.signal;
  });
  let requestSignal;
  const request = billingClient.fetchDarajaPaymentStatus(
    apiUrl,
    nativeCheckout(),
    { customerToken: 'customer-proof' },
    async (_url, init) => {
      requestSignal = init.signal;
      return new Promise((_resolve, reject) =>
        init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
      );
    },
    lifecycle.signal
  );
  const rejected = request.catch((error) => error);
  timeout.abort(new DOMException('Request timed out', 'TimeoutError'));
  const bounded = requestSignal.aborted;
  lifecycle.abort();
  await rejected;
  assert.equal(bounded, true, 'A fetch that stalls must still stop at its request timeout');
});

test('native account confirmation explains support-handled refunds before approval and after payment', () => {
  for (const status of ['pending', 'success']) {
    const copy = nativeHelpers.darajaPaymentMessage(
      nativeCheckout({ purpose: 'account_verification', status })
    );
    assert.match(copy.message, /support.*refund/i);
    assert.doesNotMatch(copy.message, /automatic.*refund/i);
  }
});

test('a late collected payment awaiting reconciliation cannot offer retry or claim failure', async () => {
  const held = nativeCheckout({
    status: 'abandoned',
    stkStatus: 'success',
    retryAllowed: false,
    requiresReconciliation: true,
    reconciliationReason: 'competing_payment',
  });
  const progress = await prepareRegistrationPayment(apiUrl, registration, 'subscription', {
    storage: storage(),
    allowRetry: true,
    fetcher: async (_url, init) => {
      assert.notEqual(init.method, 'POST');
      return response({ data: held });
    },
  });
  assert.equal(progress.kind, 'waiting');
  assert.equal(progress.payment.reconciliationReason, 'competing_payment');
  assert.equal(progress.payment.retryAllowed, false);
  assert.match(progress.message, /support.*review|review.*support/i);
  assert.doesNotMatch(progress.message, /did not complete|try again/i);
});

test('native reconciliation never clears failure recovery or unlocks the subscription receipt', async () => {
  const { subscriptionSettlement } = await import('../src/lib/billing-state.ts');
  const progress = subscriptionSettlement(
    nativeCheckout({
      status: 'failed',
      stkStatus: 'success',
      retryAllowed: false,
      requiresReconciliation: true,
      reconciliationReason: 'competing_payment',
      paymentConfirmed: false,
      entitlementsSynced: true,
      entitlements: { accessAllowed: true, coreSyncStatus: 'synced' },
    }),
    'native-reference-1',
    'https://app.markchat.co.ke/app/accounts/42/dashboard'
  );
  assert.equal(progress.failed, false);
  assert.equal(progress.requiresReconciliation, true);
  assert.equal(progress.reconciliationReason, 'competing_payment');
  assert.equal(progress.workspaceReady, false);
  assert.equal(progress.launchUrl, null);
});

test('native reconciliation and retry permission cannot both authorize another checkout', () => {
  assert.throws(
    () =>
      nativeHelpers.parseDarajaPayment(
        nativeCheckout({ status: 'failed', requiresReconciliation: true, retryAllowed: true })
      ),
    /M-Pesa.*verified/
  );
});

test('a journaled callback awaiting application preserves reconciliation without retry or receipt launch', async () => {
  const { parsePendingBillingCheckout, subscriptionSettlement } =
    await import('../src/lib/billing-state.ts');
  for (const status of ['pending', 'failed']) {
    const held = nativeCheckout({
      status,
      stkStatus: 'success',
      retryAllowed: false,
      requiresReconciliation: true,
      reconciliationReason: 'callback_unapplied',
      paymentConfirmed: false,
      entitlementsSynced: true,
      entitlements: { accessAllowed: true, coreSyncStatus: 'synced' },
    });
    const registrationProgress = await prepareRegistrationPayment(
      apiUrl,
      registration,
      'subscription',
      {
        storage: storage(),
        allowRetry: true,
        fetcher: async (_url, init) => {
          assert.notEqual(
            init.method,
            'POST',
            'A persisted callback must never trigger another checkout'
          );
          return response({ data: held });
        },
      }
    );
    assert.equal(registrationProgress.kind, status === 'pending' ? 'stk' : 'waiting');
    assert.equal(registrationProgress.payment.retryAllowed, false);
    assert.equal(registrationProgress.payment.requiresReconciliation, true);
    assert.equal(registrationProgress.payment.reconciliationReason, 'callback_unapplied');
    const existing = parsePendingBillingCheckout(held);
    assert.equal(existing.reconciliationReason, 'callback_unapplied');
    assert.equal(existing.retryAllowed, false);
    const receipt = subscriptionSettlement(
      held,
      'native-reference-1',
      'https://app.markchat.co.ke/app/accounts/42/dashboard'
    );
    assert.equal(receipt.reconciliationReason, 'callback_unapplied');
    assert.equal(receipt.requiresReconciliation, true);
    assert.equal(receipt.failed, false);
    assert.equal(receipt.paymentVerified, false);
    assert.equal(receipt.workspaceReady, false);
    assert.equal(receipt.launchUrl, null);
  }
});

for (const purpose of ['account_verification', 'subscription']) {
  test(`${purpose} initialization forwards a normalized phone through recovery into native checkout`, async () => {
    const store = storage();
    let posts = 0;
    const progress = await prepareRegistrationPayment(apiUrl, registration, purpose, {
      storage: store,
      phone: '0712 345 678',
      fetcher: async (_url, init) => {
        if (init.method !== 'POST') return response({ data: null });
        posts++;
        assert.deepEqual(JSON.parse(init.body), { paymentMethod: 'mpesa', phone: '+254712345678' });
        return response({
          checkout: nativeCheckout({
            purpose,
            amountKesCents: purpose === 'subscription' ? 350000 : 8200,
          }),
        });
      },
    });
    assert.equal(posts, 1);
    assert.equal(progress.kind, 'stk');
    assert.equal(progress.payment.provider, 'daraja');
    assert.doesNotMatch(store.getItem('markchat_verification_pending'), /phone|254712345678/);
    assert.equal(store.getItem('markchat_registration_checkout_intent'), null);
  });

  test(`${purpose} without a phone preserves the existing fetcher argument and hosted fallback`, async () => {
    const checkout = await startRegistrationCheckout(
      apiUrl,
      registration,
      purpose,
      async (_url, init) => {
        assert.deepEqual(JSON.parse(init.body), { paymentMethod: 'mpesa' });
        return response({
          checkout: {
            reference: 'hosted-registration-1',
            authorizationUrl: 'https://checkout.paystack.com/registration-fallback',
            amountKesCents: purpose === 'subscription' ? 350000 : 8200,
            currency: 'KES',
          },
        });
      }
    );
    assert.equal(checkout.authorizationUrl, 'https://checkout.paystack.com/registration-fallback');
  });

  test(`${purpose} rejects an invalid phone before any checkout POST or recovery intent is saved`, async () => {
    const store = storage();
    let posts = 0;
    const fetcher = async (_url, init) => {
      if (init.method !== 'POST') return response({ data: null });
      posts++;
      return response({ checkout: nativeCheckout({ purpose }) });
    };
    await assert.rejects(
      prepareRegistrationPayment(apiUrl, registration, purpose, {
        storage: store,
        phone: '+255712345678',
        fetcher,
      }),
      /phone/i
    );
    assert.equal(store.getItem('markchat_registration_checkout_intent'), null);
    await assert.rejects(
      startRegistrationCheckout(apiUrl, registration, purpose, fetcher, '0712-invalid'),
      /phone/i
    );
    assert.equal(posts, 0);
  });
}

test('native and hosted pending registration recovery ignore a changed invalid phone and never initialize again', async () => {
  for (const native of [true, false]) {
    const current = native
      ? nativeCheckout()
      : {
          ...nativeCheckout(),
          provider: 'paystack',
          authorizationUrl: 'https://checkout.paystack.com/existing',
        };
    const progress = await prepareRegistrationPayment(apiUrl, registration, 'subscription', {
      storage: storage(),
      phone: 'invalid-changed-phone',
      allowRetry: true,
      fetcher: async (_url, init) => {
        assert.notEqual(init.method, 'POST');
        return response({ data: current });
      },
    });
    assert.equal(progress.kind, native ? 'stk' : 'checkout');
    assert.equal(progress.payment.reference, 'native-reference-1');
  }
});

test('local cancellation and expiration never claim provider-confirmed failure', () => {
  for (const intentDisposition of ['cancelled', 'expired']) {
    const payment = nativeHelpers.parseDarajaPayment(
      nativeCheckout({ status: 'abandoned', retryAllowed: true, intentDisposition })
    );
    assert.equal(payment.intentDisposition, intentDisposition);
    const copy = nativeHelpers.darajaPaymentMessage(payment);
    assert.match(copy.title, /local checkout/i);
    assert.match(copy.message, /may still collect funds/i);
    assert.doesNotMatch(copy.message, /provider confirmed/i);
  }
});
