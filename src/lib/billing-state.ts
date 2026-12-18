import { normalizeKenyanPhone } from './kenyan-phone.ts';
export { normalizeKenyanPhone } from './kenyan-phone.ts';
import { safeLocalRedirect, safeSsoRedirect } from './customer-session.ts';
import { registrationCheckoutUrl } from './registration-client.ts';
import { parseDarajaPayment, type DarajaPayment } from './daraja-checkout.ts';

export type BillingCycle = 'monthly' | 'annual';
export type BillingPlanId = 'starter' | 'growth' | 'scale';
export type BillingPlan = {
  id: BillingPlanId;
  name: string;
  priceKesCents: number;
  annualPriceKesCents?: number;
  commercialRevisionId?: string;
  annualDiscountBps?: number;
  maxAgents: number;
  maxInboxes: number | null;
};
export type BillingCapabilities = { billingCycles?: unknown; annualDiscountPercent?: unknown };
export type BillingCatalog = {
  plans: BillingPlan[];
  billingCycles: BillingCycle[];
  annualDiscountPercent: number | null;
};
export type BillingQuote = BillingPlan & {
  billingCycle: BillingCycle;
  amountKesCents: number;
  monthlyEquivalentKesCents: number;
  savingKesCents: number;
};

const PLAN_IDS: BillingPlanId[] = ['starter', 'growth', 'scale'];
const positiveInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) > 0;
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};

export function parseBillingCatalog(value: unknown): BillingCatalog {
  const data = record(value);
  if (!Array.isArray(data.plans)) throw new Error('Current pricing could not be verified.');
  const raw = data.plans.map(record);
  const versioned = raw.length > 0 && raw.every((plan) =>
    typeof plan.commercialRevisionId === 'string' && /^[1-9]\d{0,18}$/.test(plan.commercialRevisionId) &&
    BigInt(plan.commercialRevisionId) <= 9223372036854775807n);
  if (raw.some((plan) => !PLAN_IDS.includes(plan.id as BillingPlanId)) ||
      (!versioned && raw.some((plan) => plan.commercialRevisionId !== undefined)) ||
      raw.length === 0 || new Set(raw.map((plan) => plan.id)).size !== raw.length ||
      (!versioned && raw.length !== PLAN_IDS.length))
    throw new Error('Current pricing could not be verified. Please refresh before paying.');
  const plans = PLAN_IDS.filter((id) => raw.some((plan) => plan.id === id)).map((id) => {
    const plan = raw.find((candidate) => candidate.id === id)!;
    if (!positiveInteger(plan.priceKesCents) || plan.priceKesCents > 2147483647 ||
      !positiveInteger(plan.maxAgents) ||
      (plan.maxInboxes !== null && !positiveInteger(plan.maxInboxes)))
      throw new Error('Current pricing could not be verified. Please refresh before paying.');
    const bps = versioned ? plan.annualDiscountBps : 2000;
    const validDiscount = typeof bps === 'number' && Number.isInteger(bps) && bps >= 0 && bps <= 9999;
    const expected = validDiscount
      ? Number((BigInt(plan.priceKesCents) * 12n * BigInt(10000 - bps) + 5000n) / 10000n) : null;
    const annual = positiveInteger(plan.annualPriceKesCents) &&
      plan.annualPriceKesCents <= 2147483647 && plan.annualPriceKesCents === expected;
    return {
      id,
      name: id.charAt(0).toUpperCase() + id.slice(1),
      priceKesCents: plan.priceKesCents,
      maxAgents: plan.maxAgents,
      maxInboxes: plan.maxInboxes as number | null,
      ...(versioned ? { commercialRevisionId: plan.commercialRevisionId as string } : {}),
      ...(annual ? { annualPriceKesCents: plan.annualPriceKesCents as number, annualDiscountBps: bps as number } : {}),
    };
  });
  const supportsAnnual = Array.isArray(data.billingCycles) &&
    data.billingCycles.includes('annual') && (versioned || data.annualDiscountPercent === 20) &&
    plans.every((plan) => positiveInteger(plan.annualPriceKesCents));
  const discounts = new Set(plans.map((plan) => plan.annualDiscountBps));
  return {
    plans,
    billingCycles: supportsAnnual ? ['monthly', 'annual'] : ['monthly'],
    annualDiscountPercent: supportsAnnual && discounts.size === 1 ? plans[0].annualDiscountBps! / 100 : null,
  };
}

export function supportsAnnualBilling(
  catalog: BillingCatalog,
  capabilities?: BillingCapabilities
): boolean {
  return catalog.billingCycles.includes('annual') &&
    Array.isArray(capabilities?.billingCycles) && capabilities.billingCycles.includes('annual') &&
    (catalog.plans.every((plan) => !!plan.commercialRevisionId) ||
      (catalog.annualDiscountPercent === 20 && capabilities.annualDiscountPercent === 20));
}

export function billingQuote(
  catalog: BillingCatalog,
  planId: string,
  billingCycle: BillingCycle,
  capabilities?: BillingCapabilities
): BillingQuote {
  const plan = catalog.plans.find((candidate) => candidate.id === planId);
  if (!plan) throw new Error('Select an available workspace plan.');
  if (billingCycle === 'annual' && !supportsAnnualBilling(catalog, capabilities))
    throw new Error('Annual checkout is not enabled by the billing service. Choose monthly.');
  const amountKesCents = billingCycle === 'annual' ? plan.annualPriceKesCents! : plan.priceKesCents;
  return {
    ...plan,
    billingCycle,
    amountKesCents,
    monthlyEquivalentKesCents:
      billingCycle === 'annual' ? Math.round(amountKesCents / 12) : amountKesCents,
    savingKesCents: billingCycle === 'annual' ? plan.priceKesCents * 12 - amountKesCents : 0,
  };
}

export function formatKes(cents: number): string {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    currencyDisplay: 'code',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function billingCheckoutPayload(input: {
  quote: BillingQuote;
  paymentMethod: 'card' | 'mpesa';
  phone?: string;
  callbackUrl: string;
  accountId?: string | null;
}): Record<string, string> {
  const phone = input.paymentMethod === 'mpesa' ? normalizeKenyanPhone(input.phone || '') : null;
  if (input.paymentMethod === 'mpesa' && !phone)
    throw new Error('Enter a valid Kenyan M-Pesa phone number, such as 0712 345 678.');
  return {
    planId: input.quote.id,
    ...(input.quote.commercialRevisionId ? { commercialRevisionId: input.quote.commercialRevisionId } : {}),
    paymentMethod: input.paymentMethod,
    callbackUrl: input.callbackUrl,
    ...(input.quote.billingCycle === 'annual' ? { billingCycle: 'annual' } : {}),
    ...(phone ? { phone } : {}),
    ...(input.accountId ? { account_id: input.accountId } : {}),
  };
}

export type BillingCheckout = Partial<Omit<DarajaPayment, 'provider'>> & {
  provider?: 'daraja' | 'paystack';
  reference: string;
  authorizationUrl: string | null;
  amountKesCents: number;
  currency: 'KES';
};

export function validatePromotionPreview(
  value: unknown, quote: BillingQuote, tenantId: string, code: string
) {
  const data = record(value);
  if (!tenantId || data.tenantId !== tenantId || data.planId !== quote.id ||
      quote.billingCycle !== 'monthly' || data.billingCycle !== quote.billingCycle ||
      !quote.commercialRevisionId || data.commercialRevisionId !== quote.commercialRevisionId ||
      !/^[A-Z0-9-]{3,32}$/.test(code) || data.code !== code ||
      !positiveInteger(data.grossMinor) || data.grossMinor !== quote.amountKesCents ||
      !positiveInteger(data.discountMinor) || !positiveInteger(data.amountMinor) ||
      data.discountMinor !== data.grossMinor - data.amountMinor) {
    throw new Error('The discount could not be verified. Refresh billing and try again.');
  }
  return { code, tenantId, planId: quote.id, commercialRevisionId: quote.commercialRevisionId,
    billingCycle: quote.billingCycle, grossMinor: data.grossMinor,
    discountMinor: data.discountMinor, amountMinor: data.amountMinor };
}

export function validateUpgradePreview(value: unknown, quote: BillingQuote, tenantId: string, sourcePlanId: string) {
  const data=record(value);
  if(data.tenantId!==tenantId||data.sourcePlanId!==sourcePlanId||data.targetPlanId!==quote.id||
      data.revisionId!==quote.commercialRevisionId||data.cycle!==quote.billingCycle||
      !positiveInteger(data.amountMinor)||data.amountMinor>quote.amountKesCents||
      data.renewalMinor!==quote.amountKesCents||typeof data.periodEnd!=='string'||
      !Number.isFinite(Date.parse(data.periodEnd))||typeof data.expiresAt!=='string'||
      !Number.isFinite(Date.parse(data.expiresAt))||Date.parse(data.expiresAt)<=Date.now()||
      typeof data.upgradeQuote!=='string'||data.upgradeQuote.length>2048||
      !/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(data.upgradeQuote))
    throw new Error('The upgrade quote could not be verified. Refresh Billing.');
  return {upgradeQuote:data.upgradeQuote,amountMinor:data.amountMinor,renewalMinor:data.renewalMinor,
    periodEnd:data.periodEnd,expiresAt:data.expiresAt};
}
export function validateBillingCheckout(value: unknown, quote: BillingQuote, allowHistoricalCredit = false): BillingCheckout {
  const data = record(value);
  const hasCredit = data.historicalCreditMinor !== undefined || data.grossAmountMinor !== undefined;
  const amountMatches = hasCredit
    ? allowHistoricalCredit && quote.billingCycle === 'annual' && !!quote.commercialRevisionId &&
      data.grossAmountMinor === quote.amountKesCents && positiveInteger(data.historicalCreditMinor) &&
      positiveInteger(data.amountKesCents) && data.amountKesCents < quote.amountKesCents &&
      data.historicalCreditMinor === quote.amountKesCents - data.amountKesCents
    : data.amountKesCents === quote.amountKesCents;
  const native =
    data.provider === 'daraja'
      ? parseDarajaPayment(data, { purpose: 'subscription', amountKesCents: data.amountKesCents as number })
      : null;
  const url = registrationCheckoutUrl(data.authorizationUrl);
  const pendingWithoutUrl =
    data.authorizationUrl === null &&
    data.status === 'pending' &&
    data.requiresReconciliation === true &&
    data.retryAllowed === false;
  const terminalWithoutUrl =
    data.authorizationUrl === null &&
    ['success', 'failed', 'abandoned'].includes(String(data.status)) &&
    (data.requiresReconciliation === false ||
      (data.status === 'success' && data.requiresReconciliation === true)) &&
    data.retryAllowed === (data.status === 'failed' || data.status === 'abandoned');
  if (
    typeof data.reference !== 'string' ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(data.reference) ||
    !amountMatches ||
    (quote.commercialRevisionId !== undefined && data.commercialRevisionId !== quote.commercialRevisionId) ||
    data.currency !== 'KES' ||
    (url &&
      (data.requiresReconciliation === true ||
        (data.status !== undefined && data.status !== 'pending'))) ||
    (data.planId !== undefined && data.planId !== quote.id) ||
    (data.billingCycle !== undefined && data.billingCycle !== quote.billingCycle) ||
    (quote.billingCycle === 'annual' && data.billingCycle !== 'annual') ||
    (!url && !native && !pendingWithoutUrl && !terminalWithoutUrl)
  )
    throw new Error(
      'The checkout response could not be verified. Check your payment status before trying again.'
    );
  return {
    ...native,
    ...(data.intentDisposition === 'cancelled' || data.intentDisposition === 'expired'
      ? { intentDisposition: data.intentDisposition }
      : {}),
    reference: data.reference,
    authorizationUrl: url,
    amountKesCents: data.amountKesCents as number,
    currency: 'KES',
  };
}

export type ExistingBillingCheckout = BillingCheckout & {
  planId: BillingPlanId;
  paymentMethod: 'mpesa' | 'card';
  billingCycle: BillingCycle;
  status: 'pending' | 'success' | 'failed' | 'abandoned';
  requiresReconciliation: boolean;
  reconciliationReason: string | null;
  recoveredByKey?: boolean;
  cancelAllowed?: boolean;
  intentDisposition?: 'cancelled' | 'expired' | null;
};

export function parsePendingBillingCheckout(value: unknown): ExistingBillingCheckout | null {
  if (value === null) return null;
  const data = record(value);
  if (data.provider === 'daraja') parseDarajaPayment(data, { purpose: 'subscription' });
  if (
    typeof data.reference !== 'string' ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(data.reference) ||
    !PLAN_IDS.includes(data.planId as BillingPlanId) ||
    typeof data.billingCycle !== 'string' ||
    !['monthly', 'annual'].includes(data.billingCycle) ||
    typeof data.paymentMethod !== 'string' ||
    !['mpesa', 'card'].includes(data.paymentMethod) ||
    typeof data.status !== 'string' ||
    !['pending', 'success', 'failed', 'abandoned'].includes(data.status) ||
    (data.provider !== undefined && data.provider !== 'paystack' && data.provider !== 'daraja') ||
    data.purpose !== 'subscription' ||
    data.currency !== 'KES' ||
    !positiveInteger(data.amountKesCents) ||
    typeof data.requiresReconciliation !== 'boolean' ||
    typeof data.retryAllowed !== 'boolean' ||
    (data.cancelAllowed !== undefined && typeof data.cancelAllowed !== 'boolean') ||
    (data.recoveredByKey !== undefined && typeof data.recoveredByKey !== 'boolean') ||
    (data.intentDisposition != null &&
      ((data.intentDisposition !== 'cancelled' && data.intentDisposition !== 'expired') ||
        data.status === 'pending')) ||
    (data.retryAllowed &&
      (data.requiresReconciliation || !['failed', 'abandoned'].includes(String(data.status)))) ||
    (data.cancelAllowed === true && (data.status !== 'pending' || data.requiresReconciliation)) ||
    (data.requiresReconciliation && data.authorizationUrl !== null) ||
    (data.authorizationUrl !== null &&
      (data.status !== 'pending' || !registrationCheckoutUrl(data.authorizationUrl)))
  )
    throw new Error(
      'Your existing payment could not be verified. Contact support before paying again.'
    );
  return {
    ...data,
    requiresReconciliation: data.requiresReconciliation === true,
    recoveredByKey: data.recoveredByKey === true,
    cancelAllowed:
      data.cancelAllowed === true &&
      data.status === 'pending' &&
      data.requiresReconciliation === false,
    intentDisposition:
      data.intentDisposition === 'cancelled' || data.intentDisposition === 'expired'
        ? data.intentDisposition
        : null,
    reconciliationReason: [
      'subscription_changed',
      'competing_payment',
      'callback_missing',
      'callback_unapplied',
      'initialization_unconfirmed',
    ].includes(String(data.reconciliationReason))
      ? String(data.reconciliationReason)
      : null,
  } as unknown as ExistingBillingCheckout;
}

export type SettlementProgress = {
  paymentVerified: boolean;
  entitlementsSynced: boolean;
  workspaceReady: boolean;
  launchUrl: string | null;
  failed: boolean;
  reference: string;
  amountKesCents: number;
  requiresReconciliation: boolean;
  reconciliationReason: string | null;
};

export function subscriptionSettlement(
  value: unknown,
  expectedReference: string,
  ssoUrl?: unknown,
  pageOrigin?: string
): SettlementProgress {
  const tx = record(value);
  if (
    tx.reference !== expectedReference ||
    tx.purpose !== 'subscription' ||
    tx.currency !== 'KES' ||
    !positiveInteger(tx.amountKesCents) ||
    !['pending', 'success', 'settled', 'failed', 'abandoned'].includes(String(tx.status))
  )
    throw new Error('The payment receipt could not be validated for this subscription.');
  const paymentVerified =
    (tx.status === 'success' || tx.status === 'settled') && tx.paymentConfirmed === true;
  const entitlements = record(tx.entitlements);
  const requiresReconciliation = tx.requiresReconciliation === true;
  const entitlementsSynced =
    paymentVerified &&
    !requiresReconciliation &&
    tx.entitlementsSynced === true &&
    entitlements.accessAllowed === true &&
    entitlements.coreSyncStatus === 'synced';
  const launchUrl = entitlementsSynced ? safeSsoRedirect(ssoUrl, pageOrigin) : null;
  return {
    paymentVerified,
    entitlementsSynced,
    workspaceReady: !!launchUrl,
    launchUrl,
    failed: !requiresReconciliation && (tx.status === 'failed' || tx.status === 'abandoned'),
    reference: expectedReference,
    amountKesCents: tx.amountKesCents,
    requiresReconciliation,
    reconciliationReason: [
      'subscription_changed',
      'competing_payment',
      'callback_missing',
      'callback_unapplied',
      'initialization_unconfirmed',
    ].includes(String(tx.reconciliationReason))
      ? String(tx.reconciliationReason)
      : null,
  };
}

export function billingLoginDestination(path: string): string {
  return '/login?redirect=' + encodeURIComponent(safeLocalRedirect(path));
}

export function registrationSettlement(
  statusValue: unknown,
  overviewValue: unknown
): { paymentVerified: boolean; entitlementsSynced: boolean } {
  const status = record(statusValue);
  const overview = record(overviewValue);
  const tenant = record(overview.tenant);
  const requirements = record(status.paymentRequirements);
  const entitlements = record(overview.entitlements);
  if (
    status.status !== 'completed' ||
    typeof status.tenantId !== 'string' ||
    status.tenantId !== tenant.id ||
    requirements.verification !== false ||
    requirements.subscription !== false
  )
    throw new Error('Completed workspace setup could not be verified for this signed-in account.');
  return {
    paymentVerified: true,
    entitlementsSynced:
      entitlements.accessAllowed === true && entitlements.coreSyncStatus === 'synced',
  };
}

export function trialBillingNote(value: unknown): string {
  const trial = record(value);
  if (trial.isTrial === true) {
    if (trial.isExpired === true)
      return 'Your trial has ended. A confirmed payment and workspace sync are required to restore access.';
    if (Number.isFinite(trial.hoursRemaining) && Number(trial.hoursRemaining) > 0) {
      const hours = Math.ceil(Number(trial.hoursRemaining));
      const days = Math.floor(hours / 24);
      const rest = hours % 24;
      const remaining = [
        days ? `${days} ${days === 1 ? 'day' : 'days'}` : '',
        rest ? `${rest} ${rest === 1 ? 'hour' : 'hours'}` : '',
      ].filter(Boolean).join(' and ');
      return `Your trial has ${remaining} remaining. If you pay today, you are charged now and keep your remaining trial time.`;
    }
    return 'Your trial is active. If you pay today, you are charged now.';
  }
  return 'Your selected plan is activated after confirmed payment and workspace synchronization.';
}


// A blocked checkout can simply lack a resumable URL. Only explicit
// settlement evidence should describe the payment as being under review.
export function workspacePaymentDisplay(
  reference: string,
  historyStatus: string | undefined,
  checkout: Pick<ExistingBillingCheckout, 'reference' | 'status' | 'requiresReconciliation' | 'reconciliationReason'> | null
) {
  const active = checkout?.reference === reference ? checkout : null;
  const status = active?.status ?? historyStatus;
  const review = historyStatus === 'under_review' ||
    (active?.requiresReconciliation && (active.reconciliationReason || status !== 'pending'));
  if (review) return {
    label: status === 'success' ? 'Received, awaiting review' : 'Under review',
    paid: false, hold: true,
  };
  if (status === 'success') return { label: 'Paid', paid: true, hold: false };
  if (status === 'pending') return { label: 'Awaiting confirmation', paid: false, hold: true };
  return {
    label: status === 'failed' ? 'Failed' : status === 'abandoned' ? 'Abandoned' : 'Check status',
    paid: false, hold: false,
  };
}
