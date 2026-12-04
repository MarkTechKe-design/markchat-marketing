/** A single bounded receipt-check lifetime. No payment mutations are performed here. */
export function createVerificationLifetime(durationMs = 65000, requestMs = 15000) {
  const controller = new AbortController();
  const deadline = Date.now() + durationMs;
  const timer = setTimeout(() => controller.abort(new DOMException('Verification deadline reached', 'TimeoutError')), durationMs);
  const stop = () => {
    clearTimeout(timer);
    controller.abort(new DOMException('Verification stopped', 'AbortError'));
  };
  const fetcher: typeof fetch = async (input, init = {}) => {
    controller.signal.throwIfAborted();
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new DOMException('Verification deadline reached', 'TimeoutError');
    const signals = [controller.signal, AbortSignal.timeout(Math.min(remaining, requestMs))];
    if (init.signal) signals.push(init.signal);
    const signal = AbortSignal.any(signals);
    const response = await fetch(input, { ...init, signal });
    signal.throwIfAborted();
    return response;
  };
  return { signal: controller.signal, fetcher, stop };
}
