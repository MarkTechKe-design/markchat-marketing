// Shared by the Control Plane, the Marketing browser bundle and the ingress renderer.
/** @typedef {'core'|'control'|'cms'} SurfaceId */
/** @typedef {{ coreUrl?: string, controlPlaneUrl?: string, marketingCmsUrl?: string, controlPlanePort?: number|string }} SurfaceConfig */
/** @typedef {{ id: SurfaceId, label: string, href: string, active: boolean }} SurfaceLink */

const surfaces = /** @type {const} */ ([
  {
    id: 'core',
    label: 'Core Workspace',
    key: 'coreUrl',
    entry: '/app',
    mounted: '/app',
    port: 3000,
  },
  {
    id: 'control',
    label: 'Control Panel',
    key: 'controlPlaneUrl',
    entry: '/admin',
    mounted: '/_cp/admin',
    port: 5000,
  },
  {
    id: 'cms',
    label: 'Marketing CMS',
    key: 'marketingCmsUrl',
    entry: '/dashboard',
    mounted: '/_cms/dashboard',
    port: 4321,
  },
]);

/** @param {string} hostname */
function isLoopback(hostname) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

/** @returns {never} */
function invalidConfig() {
  throw new Error('Invalid administrator navigation configuration');
}

/** @param {string} value */
function configuredUrl(value) {
  // Check the original spelling before URL normalizes dot segments, encodings
  // or noncanonical IP addresses. These URLs also go into quoted Nginx values.
  const match =
    typeof value === 'string' &&
    /^(https?):\/\/(\[[a-f0-9:]+\]|[a-z0-9.-]+)(?::([0-9]+))?(\/[a-z0-9./_~-]*)?$/i.exec(value);
  if (!match || match[0] !== value) return invalidConfig();
  const [, , rawHostname, , path = ''] = match;
  if (path.includes('//') || path.split('/').some((segment) => segment === '.' || segment === '..'))
    return invalidConfig();
  let url;
  try {
    url = new URL(value);
  } catch {
    return invalidConfig();
  }
  const host = url.hostname;
  if (
    host !== rawHostname.toLowerCase() ||
    host.endsWith('.') ||
    host.includes('..') ||
    url.port === '0'
  )
    return invalidConfig();
  if (
    !isLoopback(host) &&
    (url.protocol !== 'https:' ||
      host.endsWith('.localhost') ||
      host.startsWith('127.') ||
      host.startsWith('[::ffff:'))
  )
    return invalidConfig();
  return url;
}

/** @param {SurfaceConfig} [config] @returns {SurfaceConfig} */
export function validateSurfaceConfig(config = {}) {
  /** @type {SurfaceConfig} */
  const result = {};
  for (const { key } of surfaces) {
    const value = config[key];
    if (value === undefined || value === '') continue;
    const url = configuredUrl(value);
    // The CMS guard, assets and Bearer API share these two supported mounts.
    if (
      key === 'marketingCmsUrl' &&
      !['', '/dashboard', '/_cms', '/_cms/dashboard'].includes(url.pathname.replace(/\/$/, ''))
    )
      return invalidConfig();
    result[key] = url.href;
  }
  const port = config.controlPlanePort;
  if (port !== undefined && port !== '') {
    if (!/^\d{1,5}$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535)
      return invalidConfig();
    result.controlPlanePort = Number(port);
  }
  return result;
}

/** @param {Record<string, string | undefined>} env @returns {SurfaceConfig} */
export function surfaceConfigFromEnv(env) {
  return validateSurfaceConfig({
    coreUrl: env.CORE_PUBLIC_URL || env.PUBLIC_CORE_URL,
    controlPlaneUrl: env.CONTROL_PLANE_PUBLIC_URL || env.PUBLIC_CONTROL_PLANE_URL,
    marketingCmsUrl: env.MARKETING_CMS_PUBLIC_URL || env.PUBLIC_MARKETING_URL,
    controlPlanePort: env.CONTROL_PLANE_PORT || env.PUBLIC_CONTROL_PLANE_PORT,
  });
}

/** @param {string|URL} value */
function runtimeLocation(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** @param {{ currentUrl: string|URL, currentSurface: SurfaceId, config?: SurfaceConfig }} input @returns {SurfaceLink[]} */
export function resolveSurfaceNavigation({ currentUrl, currentSurface, config }) {
  const settings = validateSurfaceConfig(config);
  const current = runtimeLocation(currentUrl);
  const local = current && isLoopback(current.hostname);
  const currentPath =
    currentSurface === 'cms'
      ? current?.pathname.replace(/^(\/(?:_cms\/)?)dashboardMain\/?$/, '$1dashboard')
      : current?.pathname;
  return surfaces.map(({ id, label, key, entry, mounted, port }) => {
    const active = currentSurface === id;
    const explicit = settings[key];
    const dest = explicit ? new URL(explicit) : null;
    if (dest && current && (!isLoopback(dest.hostname) || local)) {
      if (isLoopback(dest.hostname)) dest.hostname = current.hostname;
      const prefix = dest.pathname.replace(/\/$/, '');
      dest.pathname = prefix.endsWith(entry) ? prefix : prefix + entry;
      return { id, label, href: dest.href, active };
    }
    /** @type {string} */
    let href = mounted;
    if (current && active && (currentPath === entry || currentPath?.startsWith(entry + '/')))
      href = entry;
    if (current && local) {
      const onMount =
        active &&
        mounted !== entry &&
        (currentPath === mounted || currentPath?.startsWith(mounted + '/'));
      const target = new URL(current.origin);
      if (!onMount && !(active && id === 'control')) {
        target.port = String(id === 'control' ? settings.controlPlanePort || port : port);
      }
      target.pathname = onMount ? mounted : entry;
      href = target.href;
    }
    return { id, label, href, active };
  });
}
