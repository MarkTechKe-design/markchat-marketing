import { safeCoreBillingOrigin } from './billing-handoff.ts';
import { parseDarajaPayment, type DarajaPayment } from './daraja-checkout.ts';
import { safeSsoRedirect } from './customer-session.ts';
import { RegistrationError, registrationRequest } from './registration-client.ts';
import type {
  BillingCapabilities,
  BillingCheckout,
  ExistingBillingCheckout,
} from './billing-state.ts';
import { parsePendingBillingCheckout } from './billing-state.ts';

export class BillingRecoveryRequired extends Error {
  reference: string | null;
  constructor(reference: string | null) {
    super(
      reference
        ? 'Your earlier payment must be checked before another checkout can start. This billing service cannot recover it automatically. Open the saved receipt or contact hello@markchat.co.ke; do not pay again.'
        : 'Your earlier checkout response was not confirmed, and this billing service cannot recover the attempt automatically. Contact MarkChat support at hello@markchat.co.ke before trying payment again.'
    );
    this.name = 'BillingRecoveryRequired';
    this.reference = reference && /^[a-zA-Z0-9_-]{8,100}$/.test(reference) ? reference : null;
  }
}

export async function fetchExistingBillingCheckout(
  apiUrl: string,
  token: string,
  options: {
    accountId?: string | null;
    allowLegacyMonthly?: boolean;
    intent?: { key: string; reference: string | null } | null;
  } = {},
  fetcher: typeof fetch = fetch
): Promise<ExistingBillingCheckout | null> {
  if (!token) throw new RegistrationError('Please sign in to recover workspace payments.', 401);
  try {
    const data = await registrationRequest(
      apiUrl,
      '/api/v1/billing/checkout/pending' +
        (options.accountId ? '?account_id=' + encodeURIComponent(options.accountId) : ''),
      {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.intent ? { 'Idempotency-Key': options.intent.key } : {}),
        },
      },
      fetcher
    );
    return parsePendingBillingCheckout(data.checkout);
  } catch (error) {
    if (error instanceof RegistrationError && error.status === 404 && options.allowLegacyMonthly) {
      if (options.intent) throw new BillingRecoveryRequired(options.intent.reference);
      return null;
    }
    throw error;
  }
}

/** A response is not abandonment unless the same reference is explicitly released. */
export async function cancelBillingCheckout(
  apiUrl: string,
  token: string,
  reference: string,
  fetcher: typeof fetch = fetch
): Promise<ExistingBillingCheckout> {
  if (!token) throw new RegistrationError('Please sign in to manage workspace payments.', 401);
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(reference)) throw new Error('Invalid payment reference.');
  const data = await registrationRequest(
    apiUrl,
    '/api/v1/billing/checkout/' + encodeURIComponent(reference) + '/cancel',
    { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
    fetcher
  );
  const checkout = parsePendingBillingCheckout(data.checkout);
  if (
    data.success !== true ||
    !checkout ||
    checkout.reference !== reference ||
    checkout.status !== 'abandoned' ||
    checkout.requiresReconciliation !== false ||
    checkout.authorizationUrl !== null ||
    !checkout.intentDisposition ||
    checkout.retryAllowed !== true ||
    (data.checkout as Record<string, unknown>).cancelAllowed !== false
  )
    throw new BillingRecoveryRequired(reference);
  return checkout;
}

export type BillingOverview = {
  tenant: { id: string; name: string; chatwootAccountId: number | string | null };
  recentPayments?: Array<{reference:string; createdAt:string; amountKesCents:number; status:string}>;
  subscription: {
    reversibleScheduleId?: string | null;
    planId: string;
    status: string;
    billingCycle: string;
    paymentMethod?: 'mpesa' | 'card' | null;
    currentPeriodEnd: string | null;
    cancellationScheduledFor?: string | null;
    renewalReminder?: {dueAt:string} | null;
    downgrade?: {planId:string;effectiveAt:string;cycle:string;status:string;usageStatus?:string} | null;
  } | null;
  plan: { id: string; name: string } | null;
  entitlements: {
    accessAllowed: boolean;
    coreSyncStatus: 'pending' | 'processing' | 'failed' | 'synced';
    workspaceProvisioningStatus?: string;
    trialInfo: unknown;
  };
  capabilities: BillingCapabilities & { trialPurchasePlans?: string[]; canApplyPromotion?: boolean; canChangePlan?: boolean; canUpgrade?: boolean; canScheduleDowngrade?: boolean; canCheckout?: boolean; canScheduleCancellation?: boolean };
};

export async function fetchBillingSubscription(
  apiUrl: string,
  token: string,
  accountId: string | null = null,
  fetcher: typeof fetch = fetch
): Promise<BillingOverview> {
  if (!token) throw new RegistrationError('Please sign in to view workspace billing.', 401);
  const data = await registrationRequest(
    apiUrl,
    '/api/v1/billing/subscription' +
      (accountId ? '?account_id=' + encodeURIComponent(accountId) : ''),
    { headers: { Authorization: `Bearer ${token}` } },
    fetcher
  );
  const overview = data as unknown as BillingOverview;
  if (
    !overview.tenant?.id ||
    typeof overview.tenant.name !== 'string' ||
    typeof overview.entitlements?.accessAllowed !== 'boolean' ||
    !['pending', 'processing', 'failed', 'synced'].includes(
      overview.entitlements?.coreSyncStatus
    ) ||
    (overview.subscription !== null &&
      (!overview.subscription?.planId || typeof overview.subscription?.status !== 'string'))
  )
    throw new Error('The live workspace subscription could not be verified. Please refresh.');
  if (accountId && String(overview.tenant.chatwootAccountId) !== accountId)
    throw new RegistrationError(
      'This customer session belongs to another workspace account. Reconnect the requested workspace.',
      403,
      'BILLING_ACCOUNT_MISMATCH'
    );
  if (overview.subscription) {
    const method = overview.subscription.paymentMethod;
    overview.subscription.paymentMethod = method === 'mpesa' || method === 'card' ? method : null;
  }
  overview.capabilities ||= {};
  return overview;
}

export async function fetchWorkspaceDestination(
  apiUrl: string,
  token: string,
  fetcher: typeof fetch = fetch,
  pageOrigin?: string
): Promise<string> {
  if (!token) throw new RegistrationError('Please sign in to open your workspace.', 401);
  const data = await registrationRequest(
    apiUrl,
    '/api/v1/auth/sso',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    },
    fetcher
  );
  const url = safeSsoRedirect(data.url, pageOrigin);
  if (!url)
    throw new Error('A safe workspace destination was not received. Please try opening it again.');
  return url;
}

/** An account-bound return reuses the Core browser session. The gateway
 * independently checks its cookie, membership and entitlement at navigation.
 * Never derive the destination from a return URL or replay the login handoff. */
export async function fetchBillingReturn(
  apiUrl: string,
  token: string,
  accountId: string | null,
  coreUrl: string,
  pageOrigin: string,
  fetcher: typeof fetch = fetch
): Promise<string> {
  if (accountId === null) return fetchWorkspaceDestination(apiUrl, token, fetcher, pageOrigin);
  const origin = safeCoreBillingOrigin(coreUrl, pageOrigin);
  if (!origin || new URL(origin).port === '3000' ||
      !/^[1-9][0-9]{0,9}$/.test(accountId) || Number(accountId) > 2147483647)
    throw new Error('The workspace gateway could not be verified. Reopen Billing from your workspace.');
  const { entitlements } = await fetchBillingSubscription(apiUrl, token, accountId, fetcher);
  if (!entitlements.accessAllowed || entitlements.coreSyncStatus !== 'synced' ||
      (entitlements.workspaceProvisioningStatus !== undefined &&
       entitlements.workspaceProvisioningStatus !== 'ready_to_verify'))
    throw new Error('Workspace access is restricted or still syncing. Refresh billing details before trying again.');
  return origin + '/app/accounts/' + accountId + '/dashboard';
}

/** Keep the verified receipt's identity when refreshing its short-lived SSO URL. */
export async function prepareWorkspaceLaunch(
  apiUrl: string,
  verifiedToken: string,
  fetcher: typeof fetch = fetch,
  pageOrigin?: string
): Promise<{ url: string; launch: () => Promise<string> }> {
  const url = await fetchWorkspaceDestination(apiUrl, verifiedToken, fetcher, pageOrigin);
  return {
    url,
    launch: () => fetchWorkspaceDestination(apiUrl, verifiedToken, fetcher, pageOrigin),
  };
}

/** An existing attempt always returns to its receipt; it never invokes checkout creation. */
export async function resolveBillingCheckout(
  existing: ExistingBillingCheckout | null,
  initialize: () => Promise<BillingCheckout>
): Promise<{ reference: string; url: string; native?: DarajaPayment }> {
  if (existing)
    return {
      reference: existing.reference,
      ...(existing.provider === 'daraja' ? { native: parseDarajaPayment(existing) } : {}),
      url: '/billing/return?reference=' + encodeURIComponent(existing.reference),
    };
  const checkout = await initialize();
  return {
    reference: checkout.reference,
    ...(checkout.provider === 'daraja' ? { native: parseDarajaPayment(checkout) } : {}),
    url:
      checkout.authorizationUrl ||
      '/billing/return?reference=' + encodeURIComponent(checkout.reference),
  };
}

/** Registration capability and customer JWT are explicit, separate authorization modes. */
export async function fetchDarajaPaymentStatus(
  apiUrl: string,
  expected: DarajaPayment,
  authorization: { customerToken: string } | { registrationId: string; verificationToken: string },
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<DarajaPayment> {
  const headers: Record<string, string> = {};
  if ('registrationId' in authorization) {
    if (!authorization.registrationId || !authorization.verificationToken)
      throw new RegistrationError('Your payment authorization expired. Do not pay again.', 401);
    headers.Authorization = `Bearer ${authorization.verificationToken}`;
    headers['X-Registration-Id'] = authorization.registrationId;
  } else {
    if (!authorization.customerToken)
      throw new RegistrationError('Please sign in to check this workspace payment.', 401);
    headers.Authorization = `Bearer ${authorization.customerToken}`;
  }
  const data = await registrationRequest(
    apiUrl,
    '/api/v1/billing/status/' + encodeURIComponent(expected.reference),
    {
      method: 'GET',
      headers,
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
    },
    fetcher
  );
  return parseDarajaPayment(data.transaction, expected);
}

