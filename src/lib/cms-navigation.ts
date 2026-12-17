import { cmsBrowserBase, cmsToken, verifyCmsSession } from './cms-session.ts';
import { resolveSurfaceNavigation } from '../shared/surface-navigation.mjs';

const CMS_MOUNT = '/_cms';
const DASHBOARD_PATH = /^\/(?:dashboard(?:\/|$)|dashboardMain\/?$)/;
const LOGIN_PATH = /^\/dashboard\/login\/?$/;
const DASHBOARD_ALIASES: Record<string, string> = {
  '/dashboardMain': '/dashboard',
  '/dashboard/pricingManage': '/dashboard/pricing',
  '/dashboard/featuresManage': '/dashboard/features',
  '/dashboard/blogManage': '/dashboard/blog',
  '/dashboard/careersManage': '/dashboard/careers',
  '/dashboard/faqsUpdate': '/dashboard/faqs',
  '/dashboard/leadsReview': '/dashboard/leads',
  '/dashboard/legalManage': '/dashboard/legal',
};

export function cmsMountPrefix(pathname: string): string {
  return pathname.startsWith(CMS_MOUNT) && DASHBOARD_PATH.test(pathname.slice(CMS_MOUNT.length))
    ? CMS_MOUNT
    : '';
}

export function normalizeDashboardPath(pathname: string): string {
  const directPath = pathname.slice(cmsMountPrefix(pathname).length).replace(/\/$/, '');
  return DASHBOARD_ALIASES[directPath] ?? directPath;
}

export function getCmsLoginDestination(requested: string | null, loginPath: string): string {
  const prefix = cmsMountPrefix(loginPath);
  const fallback = prefix + '/dashboard';
  if (!requested) return fallback;

  const [pathname] = requested.split(/[?#]/, 1);
  const directPath = pathname.slice(cmsMountPrefix(pathname).length);
  if (
    !DASHBOARD_PATH.test(directPath) ||
    LOGIN_PATH.test(directPath) ||
    /[^a-z0-9/_-]|\/\//i.test(pathname)
  ) {
    return fallback;
  }

  return prefix + directPath + requested.slice(pathname.length);
}

export function initializeCmsDashboard(page: Document, location: Location, session: Storage): void {
  const prefix = cmsMountPrefix(location.pathname);
  const directPath = location.pathname.slice(prefix.length);
  if (!DASHBOARD_PATH.test(directPath) || LOGIN_PATH.test(directPath)) return;

  if (prefix) {
    page.querySelectorAll('a[href],form[action]').forEach((element) => {
      const attribute = element.tagName === 'FORM' ? 'action' : 'href';
      const value = element.getAttribute(attribute);
      if (value && DASHBOARD_PATH.test(value.split(/[?#]/, 1)[0])) {
        element.setAttribute(attribute, prefix + value);
      }
    });
  }

  const token = cmsToken(session);
  const login = prefix + '/dashboard/login?redirect=' + encodeURIComponent(location.pathname);
  const shell = page.querySelector<HTMLElement>('.dashboard-shell');
  if (shell) {
    shell.inert = true;
    shell.hidden = true;
  }
  if (!token) {
    location.assign(login);
    return;
  }
  void verifyCmsSession(cmsBrowserBase(location.pathname), token)
    .then((valid) => {
      if (!valid) {
        session.removeItem('markchat_admin_token');
        location.assign(login);
        return;
      }
      if (shell) {
        shell.inert = false;
        shell.hidden = false;
      }
    })
    .catch(() => {
      if (shell) {
        const notice = page.createElement('p');
        notice.setAttribute('role', 'alert');
        notice.textContent = 'CMS session verification unavailable. Reload to retry.';
        shell.before(notice);
      }
    });

  const nav = page.querySelector<HTMLElement>('[data-cms-surface-switcher]');
  if (!nav) return;

  const { coreUrl, controlPlaneUrl, marketingCmsUrl, controlPlanePort } = nav.dataset;
  try {
    const links = resolveSurfaceNavigation({
      currentUrl: location.href,
      currentSurface: 'cms',
      config: { coreUrl, controlPlaneUrl, marketingCmsUrl, controlPlanePort },
    });
    nav.replaceChildren(
      ...links.map(({ label, href, active }) => {
        const link = page.createElement('a');
        link.textContent = label;
        link.setAttribute('href', href);
        if (active) link.setAttribute('aria-current', 'page');
        return link;
      })
    );
    nav.hidden = false;
  } catch {
    // Leave the switcher hidden when any configured destination is invalid.
  }
}
