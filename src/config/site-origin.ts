import brand from '../shared/brand-manifest.json' with { type: 'json' };

const originPattern = /^(https?):\/\/(\[::1\]|[a-z0-9.-]+)(?::([1-9][0-9]{0,4}))?\/?$/i;
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

function invalidOrigin(): never {
  // Avoid printing a configured value that might inadvertently contain credentials.
  throw new TypeError(
    'SITE_URL must be an HTTPS origin or an explicit loopback development origin'
  );
}

export function getSiteOrigin(configured?: string): string {
  const value = configured || brand.origin;
  const match = originPattern.exec(value);
  if (!match || match[0] !== value || Number(match[3]) > 65535) return invalidOrigin();

  const host = match[2].toLowerCase();
  if (!loopbackHosts.has(host)) {
    const labels = host.split('.');
    if (
      match[1].toLowerCase() !== 'https' ||
      host.length > 253 ||
      labels.length < 2 ||
      /^[0-9.]+$/.test(host) ||
      /\.(?:localhost|local|internal|lan|home)$/.test(host) ||
      !labels.every((label) => dnsLabel.test(label))
    ) {
      return invalidOrigin();
    }
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalidOrigin();
  }
  // Reject aliases the URL parser silently normalizes, such as abbreviated or hex IPv4.
  if (url.hostname !== host) return invalidOrigin();
  return url.origin;
}
