/** Native STK state is separate from hosted checkout and workspace activation. */
export type DarajaPayment = {
  provider: 'daraja';
  reference: string;
  purpose: 'subscription' | 'account_verification';
  amountKesCents: number;
  currency: 'KES';
  status: 'pending' | 'success' | 'failed' | 'abandoned';
  stkStatus: 'pending' | 'success' | 'failed' | 'cancelled' | 'timeout' | null;
  intentDisposition?: 'cancelled' | 'expired' | null;
  retryAllowed: boolean;
  requiresReconciliation: boolean;
  reconciliationReason: string | null;
};
export type DarajaCheckout = DarajaPayment & { authorizationUrl: null };
export type DarajaExpectation = {
  reference?: string;
  purpose?: DarajaPayment['purpose'];
  amountKesCents?: number;
};

export function parseDarajaPayment(
  value: unknown,
  expected: DarajaExpectation = {}
): DarajaPayment {
  const data = value as Partial<DarajaCheckout> | null;
  if (
    !data ||
    data.provider !== 'daraja' ||
    typeof data.reference !== 'string' ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(data.reference) ||
    !['subscription', 'account_verification'].includes(String(data.purpose)) ||
    !Number.isSafeInteger(data.amountKesCents) ||
    Number(data.amountKesCents) <= 0 ||
    data.currency !== 'KES' ||
    !['pending', 'success', 'failed', 'abandoned'].includes(String(data.status)) ||
    (data.stkStatus !== null &&
      data.stkStatus !== undefined &&
      !['pending', 'success', 'failed', 'cancelled', 'timeout'].includes(data.stkStatus)) ||
    (data.intentDisposition != null &&
      (!['cancelled', 'expired'].includes(data.intentDisposition) || data.status === 'pending')) ||
    typeof data.requiresReconciliation !== 'boolean' ||
    typeof data.retryAllowed !== 'boolean' ||
    (data.retryAllowed && data.status !== 'failed' && data.status !== 'abandoned') ||
    (data.requiresReconciliation && data.retryAllowed) ||
    (data.authorizationUrl !== undefined && data.authorizationUrl !== null) ||
    (expected.reference !== undefined && data.reference !== expected.reference) ||
    (expected.purpose !== undefined && data.purpose !== expected.purpose) ||
    (expected.amountKesCents !== undefined && data.amountKesCents !== expected.amountKesCents)
  )
    throw new Error(
      'The M-Pesa payment status could not be verified. Check this reference again before making another payment.'
    );
  return {
    provider: 'daraja',
    reference: data.reference,
    purpose: data.purpose as DarajaPayment['purpose'],
    amountKesCents: data.amountKesCents!,
    currency: 'KES',
    status: data.status as DarajaPayment['status'],
    stkStatus: data.stkStatus || null,
    intentDisposition: data.intentDisposition ?? null,
    retryAllowed: data.retryAllowed,
    requiresReconciliation: data.requiresReconciliation,
    reconciliationReason: [
      'subscription_changed',
      'competing_payment',
      'callback_missing',
      'callback_unapplied',
      'initialization_unconfirmed',
    ].includes(String(data.reconciliationReason))
      ? data.reconciliationReason!
      : null,
  };
}

/** A provider query is not a receipt: only the transaction's settled status wins. */
export function darajaPaymentMessage(
  payment: DarajaPayment,
  exhausted = false
): { title: string; message: string } {
  const refundNote =
    payment.purpose === 'account_verification'
      ? ' MarkChat support handles the refund after this account confirmation payment is received. Keep this reference.'
      : '';
  if (payment.status === 'success')
    return {
      title: 'M-Pesa payment received',
      message:
        (payment.requiresReconciliation
          ? 'Your payment was received. MarkChat support needs to reconcile it before it can be applied. Keep this reference and do not pay again.'
          : 'Your payment is confirmed. Workspace access becomes available after setup and synchronization are complete.') +
        refundNote,
    };
  if (payment.requiresReconciliation && payment.status !== 'pending')
    return {
      title: 'M-Pesa payment needs review',
      message:
        'MarkChat support must review this reference before any further payment. Keep your reference and do not pay again.' +
        refundNote,
    };
  if (payment.status === 'abandoned' && payment.intentDisposition)
    return {
      title:
        payment.intentDisposition === 'expired'
          ? 'Local checkout expired'
          : 'Local checkout cancelled',
      message:
        'This checkout was released locally. An earlier M-Pesa prompt may still collect funds. Do not approve the old prompt; keep this reference and review live billing before starting another payment.',
    };
  if (payment.status === 'failed' || payment.status === 'abandoned')
    return {
      title:
        payment.stkStatus === 'cancelled'
          ? 'M-Pesa request cancelled'
          : payment.stkStatus === 'timeout'
            ? 'M-Pesa request timed out'
            : 'M-Pesa payment not completed',
      message: payment.retryAllowed
        ? 'This attempt is no longer active locally. Review the saved payment and provider result before choosing to try again.'
        : 'This attempt did not complete. Keep this reference and contact MarkChat support before starting another payment.',
    };
  if (exhausted || payment.requiresReconciliation)
    return {
      title: 'M-Pesa confirmation is still pending',
      message:
        'We have not confirmed the result of this request. Check this reference again or contact support. Do not start another payment while confirmation is pending.' +
        refundNote,
    };
  return {
    title: 'Check your phone for M-Pesa',
    message:
      'If the M-Pesa prompt appears, review the amount and enter your PIN on your phone. Keep this page open while we check the result. Never enter your PIN on this website.' +
      refundNote,
  };
}

function waitForPoll(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason || new DOMException('Polling stopped.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/** Read-only bounded checks; errors and local time limits never authorize a retry. */
export async function pollDarajaPayment(
  load: () => Promise<DarajaPayment>,
  onUpdate: (payment: DarajaPayment) => void,
  options: {
    attempts?: number;
    intervalMs?: number;
    deadlineMs?: number;
    signal?: AbortSignal;
    now?: () => number;
    wait?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
  } = {}
): Promise<{ payment: DarajaPayment | null; exhausted: boolean }> {
  const now = options.now || Date.now;
  const deadline = now() + (options.deadlineMs ?? 65000);
  const attempts = Math.min(30, Math.max(1, options.attempts ?? 30));
  let payment: DarajaPayment | null = null;
  for (let attempt = 0; attempt < attempts && now() < deadline; attempt++) {
    options.signal?.throwIfAborted();
    payment = await load();
    options.signal?.throwIfAborted();
    onUpdate(payment);
    if (payment.status !== 'pending') return { payment, exhausted: false };
    if (attempt + 1 < attempts && now() < deadline)
      await (options.wait || waitForPoll)(options.intervalMs ?? 2000, options.signal);
  }
  return { payment, exhausted: true };
}
