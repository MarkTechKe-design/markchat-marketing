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

## Backend integration handoff (not mounted in marketing)

`src/lib/server/about-cms.ts` implements the Fetch Request/Response route
contract, with injected `verifyCmsBearer`, `AboutCmsStore`, and the existing CMS
origin allowlist. Mount it **inside the authoritative CMS API**, not in the
static Astro Worker, Control Plane or Chatwoot. The verifier must validate the
existing CMS token's signature/session, expiry, revocation and CMS administrator
role, and return the real administrator's stable ID. Never substitute a passkey,
customer token, Control Plane cookie, shared service token or a browser-supplied
role. The host API retains its existing CORS/preflight, body and rate limits.

The handler returns the original three response envelopes plus an additive
opaque `revision` (null only for an uninitialized editable record). It also
provides an optional authenticated explicit publication route:

- POST `/api/admin/cms/about/settings/publish` with `{ "revision": "<current draft>" }`.
- Map this operation to the bridge's existing publishing lifecycle. A stale
  revision returns 409; saving alone does not publish. Neither operation claims
  to have deployed the static site.
- The actual CMS repository must atomically commit a new immutable draft revision,
  the draft pointer, and an attributed audit event. Publication must atomically
  compare the current draft, update the public pointer and record the audit
  event. A database error is not an empty record. Never return a saved receipt
  before commit.
- The test-only SQLite fixture demonstrates transaction and restart semantics;
  it is **not** a new production database or a replacement identity service.
  No production CMS repository or deployment has been located in the connected
  GitHub installation as of this handoff.

The contract rejects unknown/missing fields, invalid cardinalities, HTML angle
brackets and prohibited control characters. Public fallback still applies to
invalid individual fields. Administrative writes are bounded at 512 KiB and
require the complete validated shape; the browser verifies that the returned
saved content matches the submitted normalized content.

For controlled publication builds, set the existing `PUBLIC_BRIDGE_API_URL` to
the authoritative CMS base and enable the build-only
`ABOUT_CMS_REQUIRE_PUBLISHED=1`. The public request has a five-second timeout;
strict publication builds stop if the CMS cannot return a complete published
record instead of silently replacing it with defaults. Unconfigured ordinary
builds continue to use reviewed defaults. After a successful rebuild, verify
the deployed HTML against the intended published revision. The default
regression build uses seed copy, not live editorial modifications.

## Verification

```sh
npm ci
npm run check
npm run build
npm test
node --experimental-strip-types --test tests/about-cms-contract.test.mjs
```

For optional real-browser verification, install Playwright in a disposable
checkout (`npm install --no-save --package-lock=false playwright`), run
`npx playwright install chromium`, then start `npm run preview` in a separate
terminal and run `node scripts/test-about-browser.mjs`. Screenshots are written
to the local `about-qa/` directory. Inspect 375px and 1440px in light/dark and
normal/reduced motion, and verify the no-JavaScript content path. The
existing repository has no `verify:market` script; `npm test` is its production
preview verification runner.
