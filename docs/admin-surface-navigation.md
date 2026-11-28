# Administrator surface navigation

The CMS dashboard uses the same dependency-free URL policy as the Control Plane: `src/shared/surface-navigation.mjs`, with the matching `tests/fixtures/surface-navigation.json`. Keep both copies identical when changing the policy.

The three destinations are Core Workspace, Control Panel and Marketing CMS. The CMS resolves them from the actual browser location, after the existing session-presence guard, and marks Marketing CMS as current. The central CMS API still verifies Bearer credentials; navigation does not confer privileges or move tokens between surfaces.

## Build configuration

| Canonical build setting | Public alias | Bare-origin entrypoint |
| --- | --- | --- |
| `CORE_PUBLIC_URL` | `PUBLIC_CORE_URL` | `/app` |
| `CONTROL_PLANE_PUBLIC_URL` | `PUBLIC_CONTROL_PLANE_URL` | `/admin` |
| `MARKETING_CMS_PUBLIC_URL` | `PUBLIC_MARKETING_URL` | `/dashboard` |

Canonical settings take precedence. They contain public URLs only and are validated before being serialized into the page. A mount such as `https://app.markchat.co.ke/_cp` resolves to `/_cp/admin`; a complete entrypoint is preserved. External origins require HTTPS. Credentials, traversal, ambiguous encodings, queries and fragments are rejected. Change these settings before `npm run build` and rebuild when they change.

CMS URLs accept an origin root, `/dashboard`, `/_cms`, or `/_cms/dashboard`, with an optional trailing slash. Other CMS prefixes are rejected because the dashboard API and authentication routes support these explicit mounts.

Keep the existing `PUBLIC_CONTROL_PLANE_URL` at the customer API base; use `CONTROL_PLANE_PUBLIC_URL` when its admin entry uses a different mount. An explicit `PUBLIC_CORE_URL=http://localhost:8088` continues to select billing/Core ingress. If Core is unconfigured, local navigation uses port 3000.

Without configuration, literal loopback pages preserve their hostname (`localhost` versus `127.0.0.1`) and use Core 3000, CP 5000 and CMS 4321. For a CP preview on 4015, configure `CONTROL_PLANE_PUBLIC_URL=http://localhost:4015`, or `PUBLIC_CONTROL_PLANE_PORT=4015`. On production, omitted destinations use the shared `/app`, `/_cp/admin`, `/_cms/dashboard` routes; the current direct CMS page stays at `/dashboard`. Configure separate production origins explicitly if they do not have these shared aliases. Loopback destinations are never used on public pages.

Example matching the supplied CP Nginx ingress:

```dotenv
CORE_PUBLIC_URL=https://app.markchat.co.ke
CONTROL_PLANE_PUBLIC_URL=https://app.markchat.co.ke/_cp
MARKETING_CMS_PUBLIC_URL=https://app.markchat.co.ke/_cms
```

## Mounted CMS

The shell preserves `/_cms` for navigation, login return paths and logout. Trailing-slash and legacy navigation are normalized for active sidebar states. The login redirect allowlist accepts only literal local dashboard paths. It never accepts an external redirect URL. Automatic sign-in redirects carry only the current pathname, keeping existing query strings and browser-only fragments out of the login request.

The Item #3 Control Plane Nginx template removes its old CMS bar injection, preventing duplicates. Deploy this CMS build before or alongside that ingress template. The CP template still supplies the signed Core bar without changing Core Rails/Vue files. Its `deploy/ADMIN_SURFACE_NAVIGATION.md` documents the matching public URL settings, independent static/API upstreams, narrow alias routes and native ingress smoke command.

Unit tests use the real shared policy and executable DOM adapter. They do not replace browser layout and live Nginx verification. Run `npm run check`, `npm run build` and `npm test`, then verify all three destinations and mounted login/logout at the actual deployment origins.
