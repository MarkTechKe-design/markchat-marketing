# Item 4: Canonical MarkChat branding — implementation and verification

Date: 28 November 2026. Branch: `feat/canonical-brand-whitelabel`, created independently in both repositories from the verified Item #3 file trees. This report records local implementation and execution evidence; it is not a production deployment record.

## Publication prerequisites

| Item | Control Plane draft | Marketing draft |
| --- | --- | --- |
| Item #2 billing workspace portal | [PR #3](https://github.com/MarkTechKe-design/markchat-control-plane/pull/3) | [PR #16](https://github.com/MarkTechKe-design/markchat-marketing/pull/16) |
| Item #3 environment-aware switcher | [PR #4](https://github.com/MarkTechKe-design/markchat-control-plane/pull/4) | [PR #17](https://github.com/MarkTechKe-design/markchat-marketing/pull/17) |

Item #2 drafts already existed and were retained. Item #3 drafts were published and read back as open, draft and mergeable, based on `feat/billing-workspace-portal`. Their remote trees exactly match the verified local trees: Control Plane `79ec073ffb001017ebf23cbd438f74a5d2fa0d22`, Marketing `68b2c85c6a2714a8f8159cf2e4bb7088eff9a6ab`. Nothing was merged or deployed. Item #4 remains a local, reviewed branch.

## Implemented behavior

- The identical `src/shared/brand-manifest.json` files define the canonical name, organization, approved paths, dimensions and SHA-256 hashes. All seven supplied PNG/ICO assets retain their original bytes. The retired `/images/og-image.png` compatibility URL now serves an exact copy of the official 512 px icon.
- Marketing shares `BrandImage.astro` and `BrandHead.astro` across headers, footers, auth, billing, error pages and CMS. Expanded sidebars and sign-in use the theme-specific wordmarks; compact navigation uses the actual icon. Conceptual previews no longer substitute a letter box or generic chat glyph. Explicit width/height attributes reserve the intrinsic aspect ratios.
- The default OG/Twitter image uses the official icon. Page-specific article images remain supported. Validated `SITE_URL` consistently controls canonical metadata, sitemap and RSS, including explicit Astro CLI modes. Full and legacy legal URLs read the same published CMS policy collection.
- Public prose and rendered administrative labels use MarkChat/Core terminology. Native SDK methods, database fields, route names, error codes and immutable audit records keep their existing contracts. New provider error bodies cannot enter customer-facing responses; historical diagnostics are suppressed only in the visible evidence presentation.
- The existing OTP sender uses a validated mailbox with a fixed MarkChat display name, escaped branded HTML, a white logo surface and a plain-text alternative. Resend/SMTP transport, limits, timeouts and provider-failure redaction remain in place. No email was sent during verification.
- The operator-only `syncCoreWhiteLabelConfig` supports explicit audit/apply. It manages the nine public branding strings plus native `DISPLAY_MANIFEST=false`, verifies every remote artwork hash before writes, uses native Rails typed setters in a serialized transaction, preserves lock flags and unchanged timestamps, clears the native cache after commit and verifies both stored and effective values.
- The native compatibility boundary is the reviewed Core 4.19.1/cache contract. Unsupported releases fail before artwork/configuration access. A native edition restriction prevents writes; eligibility is rechecked against the locked pricing-plan row inside the transaction after preflight. License, plan and reconciliation behavior remain unchanged.
- The optional inbox HMAC row is never loaded or modified. Missing or intentional legacy maintenance notices are preserved; an upstream-branded notice receives a content-free operator-review status. Core sender drift is reported without exposing addresses or credentials.
- Mounted CMS wordmarks use exact Nginx aliases with GET/HEAD-only access, disabled request-body forwarding, stripped request credentials and `nosniff`. Unknown files under that artwork namespace return 404.

## Final required gates

| Repository | Command | Observed result |
| --- | --- | --- |
| Marketing | `npm run check` | ESLint and Prettier pass; Astro checks 224 files with 0 errors, 0 warnings and 0 hints |
| Marketing | `npm run build` | Successful static build, 168 pages |
| Marketing | `npm test` | 332 passed; 0 failed; 0 skipped |
| Control Plane | `npm test` | 522 total: 504 passed; 0 failed; 18 native Nginx checks skipped |
| Control Plane | `npm run verify:syntax` | 180 tracked JS/MJS/CJS files parsed successfully |
| Control Plane | `MC_MARKETING_DIR=<verified marketing checkout> npm run verify:brand` | All seven packaged/public artwork hashes, dimensions, ICO entries, manifests and CMS icon definitions match |
| Both | `git diff --check` | Passed |

The Control Plane full suite ran through the existing isolated service harness with real disposable PostgreSQL 17 and Redis 7. A temporary MRI Ruby 3.3.13 executable enabled the native script fixtures; the newly added Ruby fixture did not skip. That fixture uses model/cache substitutes and is not a live Rails installation test. The 18 skips require the native Docker/Nginx ingress environment. Chromium was unavailable, so no browser screenshot or measured CLS claim is made.

Regression coverage includes substituted artwork, URL-origin attacks, HTML mail escaping, immutable audit preservation, safe failure replay, all built public/auth/billing/CMS/error brand surfaces, exact SDK exceptions, CMS legal aliases, explicit build modes, remote asset MIME/size/redirect/hash checks, native sync idempotence, rollback and cache retry, protected rows, unsupported releases and concurrent plan-change refusal. Independent reviewers identified and verified corrections for the native version guard, transactional plan check, verifier/runtime override parity, default cross-repository verification, static image proxy methods and staging-origin behavior.

## Deployment boundary and separate findings

No upstream Rails/Vue source, live installation configuration, production PostgreSQL/Redis, provider account, or license setting was changed. Core remains connected through supported configuration only. Deploy the Marketing artwork and legal policies before an authorized native apply, configure the real Core sender in web and worker runtimes, and run the documented audit against the actual installed release/edition. Real Nginx, browser/theme inspection, mail receipt and post-reconciliation acceptance remain deployment checks.

The pre-existing Core-enabled `AuthService.resetPassword` in `markchat-control-plane/src/modules/auth/auth.service.js` returns a success response without updating credentials. This is a separate authentication implementation gap, not repaired or certified by Item #4. Local credential recovery already fails closed. Do not treat password-reset completion as production-verified from these branding checks.

Core owns linked-account recovery email. Control Plane has no existing billing-notice delivery queue; payment-provider receipt branding needs provider-level verification. The work does not claim that new receipt emails were implemented or sent.
