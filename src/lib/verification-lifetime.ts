/** A bounded receipt verification lifetime, including body consumption. */
export function createVerificationLifetime(
  durationMs = 65000,
  requestMs = 15000,
  transport: typeof fetch = fetch
) {
  const controller = new AbortController();
  const deadline = Date.now() + durationMs;
  const timer = setTimeout(
    () => controller.abort(new DOMException('Verification deadline reached', 'TimeoutError')),
    durationMs
  );
  const stop = () => {
    clearTimeout(timer);
    controller.abort(new DOMException('Verification stopped', 'AbortError'));
  };
  const guard = () => {
    if (Date.now() >= deadline && !controller.signal.aborted)
      controller.abort(new DOMException('Verification deadline reached', 'TimeoutError'));
    controller.signal.throwIfAborted();
  };
  const fetcher: typeof fetch = async (input, init = {}) => {
    guard();
    const signals = [
      controller.signal,
      AbortSignal.timeout(Math.max(1, Math.min(deadline - Date.now(), requestMs))),
    ];
    if (init.signal) signals.push(init.signal);
    const signal = AbortSignal.any(signals);
    const response = await transport(input, { ...init, signal });
    const body = await response.arrayBuffer();
    signal.throwIfAborted();
    guard();
    // Consume the real response under the original fetch signal before returning.
    return new Response([204, 205, 304].includes(response.status) ? null : body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
  const wait = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      try {
        guard();
      } catch (error) {
        reject(error);
        return;
      }
      const abort = () => {
        clearTimeout(delay);
        reject(controller.signal.reason);
      };
      const delay = setTimeout(() => {
        controller.signal.removeEventListener('abort', abort);
        try {
          guard();
          resolve();
        } catch (error) {
          reject(error);
        }
      }, ms);
      controller.signal.addEventListener('abort', abort, { once: true });
    });
  return { signal: controller.signal, fetcher, stop, guard, wait };
}
