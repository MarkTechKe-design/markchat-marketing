export const CMS_TOKEN_KEY = 'markchat_admin_token';
export function cmsBrowserBase(pathname: string): string {
  if (pathname.startsWith('/_cms/dashboard')) return '/_cms';
  const configured = import.meta.env?.PUBLIC_CMS_BROWSER_BASE || '/_cms';
  if (configured !== '/_cms')
    throw Error('CMS browser base must be the restricted same-origin mount');
  return configured;
}
export function cmsToken(storage: Storage): string {
  const value = storage.getItem(CMS_TOKEN_KEY) || '';
  return /^mc_cms_[a-f0-9]{64}$/.test(value) ? value : '';
}
export async function verifyCmsSession(base: string, token: string): Promise<boolean> {
  if (!/^mc_cms_[a-f0-9]{64}$/.test(token)) return false;
  const response = await fetch(base + '/api/admin/cms/session', {
    headers: { Authorization: 'Bearer ' + token },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw Error('CMS session verification unavailable');
  return (await response.json()).authenticated === true;
}
export async function revokeCmsSession(base: string, token: string): Promise<void> {
  if (!token) return;
  const response = await fetch(base + '/api/admin/cms/logout', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: '{}',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401) return;
  if (!response.ok || (await response.json()).success !== true)
    throw Error('Server logout not confirmed');
}
