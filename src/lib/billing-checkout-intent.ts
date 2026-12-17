import type { CustomerStorage } from './customer-session.ts';

const STORAGE_KEY = 'markchat_billing_checkout_intent';
export type BillingCheckoutIntent = {
  tenantId: string;
  key: string;
  fingerprint: string;
  reference: string | null;
  upgrade?: { token: string; amountMinor: number };
  selection: { planId: string; paymentMethod: string; billingCycle: string };
};

function browserStorage(): CustomerStorage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function readBillingCheckoutIntent(
  tenantId: string,
  storage = browserStorage()
): BillingCheckoutIntent | null {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null');
    if (!value || value.tenantId !== tenantId) return null;
    if (
      /^[a-f0-9-]{36}$/.test(value.key) &&
      /^[a-f0-9]{64}$/.test(value.fingerprint) &&
      (value.reference === null || /^[a-zA-Z0-9_-]{8,100}$/.test(value.reference)) &&
      ['starter', 'growth', 'scale'].includes(value.selection?.planId) &&
      ['mpesa', 'card'].includes(value.selection?.paymentMethod) &&
      ['monthly', 'annual'].includes(value.selection?.billingCycle) &&
      (value.upgrade === undefined || (typeof value.upgrade?.token === 'string' && value.upgrade.token.length<=2048 &&
        /^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(value.upgrade.token) && Number.isSafeInteger(value.upgrade.amountMinor) && value.upgrade.amountMinor>0))
    )
      return value;
  } catch {
    /* A malformed marker cannot authorize payment or another tenant. */
  }
  return null;
}

export async function beginBillingCheckoutIntent(
  tenantId: string,
  payload: Record<string, string | number> & { promotionAmountMinor?: number },
  storage = browserStorage(),
  upgradeAmountMinor?: number
): Promise<BillingCheckoutIntent> {
  if (!storage)
    throw new Error(
      'Enable browser session storage before starting checkout so payment retries can be recovered safely.'
    );
  const { promotionCode, promotionAmountMinor } = payload;
  const promoted = promotionCode !== undefined || promotionAmountMinor !== undefined;
  if (promoted && (typeof promotionCode !== 'string' || !/^[A-Z0-9-]{3,32}$/.test(promotionCode) ||
      !Number.isSafeInteger(promotionAmountMinor) || Number(promotionAmountMinor) <= 0 ||
      !payload.commercialRevisionId || payload.upgradeQuote || payload.billingCycle !== 'monthly')) {
    throw new Error('Review the monthly promotion before checkout.');
  }
  const selection = {
    planId: String(payload.planId),
    paymentMethod: String(payload.paymentMethod),
    billingCycle: String(payload.billingCycle || 'monthly'),
  };
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(
      JSON.stringify({
        tenantId,
        ...selection,
        phone: payload.phone || '',
        accountId: payload.account_id || '',
        ...(payload.commercialRevisionId ? { commercialRevisionId: payload.commercialRevisionId } : {}),
        ...(promoted ? { promotionCode, promotionAmountMinor } : {}),
        ...(payload.upgradeQuote ? { upgradeQuote: payload.upgradeQuote, upgradeAmountMinor } : {}),
      })
    )
  );
  const fingerprint = Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  const previous = readBillingCheckoutIntent(tenantId, storage);
  if (previous) {
    if (previous.fingerprint !== fingerprint)
      throw new Error(
        'An earlier checkout is still awaiting confirmation. Refresh billing details before changing the plan, payment method, or phone.'
      );
    return previous;
  }
  const intent: BillingCheckoutIntent = { tenantId, key: crypto.randomUUID(), fingerprint, reference: null, selection,
    ...(typeof payload.upgradeQuote === 'string' && payload.upgradeQuote && Number.isSafeInteger(upgradeAmountMinor) && upgradeAmountMinor!>0 ? {upgrade:{token:payload.upgradeQuote,amountMinor:upgradeAmountMinor!}} : {}) };
  storage.setItem(STORAGE_KEY, JSON.stringify(intent));
  return intent;
}

export function recordBillingCheckoutReference(
  tenantId: string,
  reference: string,
  expectedKey: string,
  storage = browserStorage()
): void {
  const intent = readBillingCheckoutIntent(tenantId, storage);
  if (
    intent &&
    intent.key === expectedKey &&
    (intent.reference === null || intent.reference === reference) &&
    /^[a-zA-Z0-9_-]{8,100}$/.test(reference)
  )
    storage?.setItem(STORAGE_KEY, JSON.stringify({ ...intent, reference }));
}

export function clearBillingCheckoutIntent(
  referenceOrKey: string,
  storage = browserStorage()
): void {
  try {
    const intent = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null');
    if (intent?.reference === referenceOrKey || intent?.key === referenceOrKey)
      storage?.removeItem(STORAGE_KEY);
  } catch {
    /* The server remains authoritative when browser storage is unavailable. */
  }
}

