# Item 4: Canonical MarkChat artwork and native white label

## Scope and contracts

Stack this work on the verified environment-aware switcher tree. Keep Core source, license/edition controls, authentication tokens, native SDK identifiers, immutable audit records and billing contracts intact. Both repositories carry the same canonical artwork manifest; the existing supplied PNG/ICO bytes remain unchanged. Existing `siteConfig.logo` consumers remain compatible.

## Implementation

1. Centralize canonical asset metadata (paths, intrinsic dimensions and SHA-256) and reuse the official theme-aware wordmarks and compact icon throughout public, auth, billing, error and CMS surfaces. Replace the legacy default social preview. Add legal-path aliases that preserve the published CMS policy source.
2. Provide an operator-only `syncCoreWhiteLabelConfig` plus an audit/apply CLI. Validate configured public origins before any write. Use the native Rails model setters for the nine public strings and boolean DISPLAY_MANIFEST; serialize runs, write only changed typed values transactionally, invalidate cache and verify persisted/effective state. Never issue guessed raw JSONB updates. Audit is read-only; apply must be explicit. Verify published asset hashes before apply.
3. Preserve the optional inbox HMAC secret and unrelated rows. Do not create the non-native MAINTENANCE_NOTICE key or erase intentional notices; flag any legacy upstream-branded notice for operator review without printing content. Report unsupported runtime keys, sender drift, cache failure and effective-value drift with nonzero status. Do not bypass native edition reconciliation.
4. Use canonical MarkChat sender display/artwork in the existing OTP delivery path. Keep provider failures generic and rendered admin/customer errors free of upstream brand or provider payloads; preserve machine codes and audit evidence. Core reset mail stays Core-owned through supported native configuration and sender deployment checks. No receipt delivery exists in this checkout, so do not claim newly sent billing mail.
5. Keep mounted CMS artwork working through explicit ingress routes and rewrites. Use contract/render tests and byte verification for both themes, compact/mobile marks, safe configured URLs, native sync idempotence, hygiene and public error presentation.

## Verification

Run focused regression checks as each task lands, then Control Plane `npm test` with disposable PostgreSQL/Redis and `npm run verify:syntax`, and Marketing `npm run check`, `npm run build`, `npm test`. Run independent review and resolve findings before local commits. Native Core Rails, Nginx, email-provider and live visual acceptance remain explicitly distinguished from tests supported by this environment. Item 4 is not deployed or published without separate authorization.
