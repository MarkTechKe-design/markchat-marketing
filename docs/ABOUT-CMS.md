# About page — editorial content and publishing contract

The About page is generated at build time, like the other public Astro routes.
`src/lib/about-content.ts` defines the complete v1 text shape and reviewed fallback
copy. The About editor at `/dashboard/about/` uses the existing CMS Bearer session
and the existing bridge URL/subpath routing in `src/lib/cms-api.ts`.

## Required bridge contract

The external CMS service must implement the following endpoints before production
editing is enabled. This repository is a static marketing site and does not own
the bridge database or authorization implementation.

- Public GET `/api/public/about/settings`: return
  `{ "status": "published", "content": { ... } }` for the published record only.
- Authenticated GET `/api/admin/cms/about/settings`: return
  `{ "content": { ... } }` for the administrator's editable record, initialized
  with DEFAULT_ABOUT_CONTENT.
- Authenticated POST `/api/admin/cms/about/settings`: accept
  `{ "content": { ... } }`; validate the full known shape, authenticate and authorize
  CMS administrators, persist the record, audit the change, and only then return
  `{ "saved": true, "content": { ... } }`.
- Keep drafts out of the public endpoint. Use the bridge's authorized publishing
  lifecycle; trigger a controlled marketing rebuild after publishing.

The public route falls back per field for incomplete published records and to the
entire seed on malformed/draft/unavailable responses. The editor is read-only if
the bridge cannot load a complete record; it does not simulate a server save via
localStorage. Destinations, SVG geometry and icons are fixed for safety; all
editorial text, including diagram labels and CTA text, is in the content contract.

The 30-day trial is the standard default, not a fixed promise: registration
confirms current policy. Channel and SMS integration availability and provider
fees depend on configuration. Do not publish a specific grace period, markup
guarantee or uptime SLA until the current authoritative billing policy, provider
terms and reliability commitments have been verified.

## Verification

```sh
npm ci
npm run check
npm run build
npm test
```

For optional real-browser verification, install Playwright in a disposable
checkout (`npm install --no-save --package-lock=false playwright`), run
`npx playwright install chromium`, then start `npm run preview` in a separate
terminal and run `node scripts/test-about-browser.mjs`. Screenshots are written
to the local `about-qa/` directory. Inspect 375px and 1440px in light/dark and
normal/reduced motion, and verify the no-JavaScript content path. The
existing repository has no `verify:market` script; `npm test` is its production
preview verification runner.
