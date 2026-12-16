# MarkChat Phase 9 — Milestone A implementation ledger

Date: 2026-12-15. Branch: `feat/phase9-integration-foundations`. This branch is not authorized for merging.

## Authoritative source baseline

- Control Plane main: `156989fc38aa3a52132add6d4adc45b68c56c613` (tree `70909bc5f3959c13ef17cde279a7314ea041613e`).
- Marketing main: `f9ed831f0e7434e5d448daafe1fa0a9f4127f430` (tree `705a693b670663bc82723e6fce9af27abd2f5ccf`).
- Isolated Mac worktrees exist, with the original Control Plane `deploy/scripts/apply-core-branding.rb` modification preserved.

## Security fix and focused acceptance

- `e7abdfcd9aa1d8fea30ae55c52b08dd1c5a73673`: `src/lib/registration-client.ts` explicitly uses `redirect: 'error'` for sensitive JSON API requests, overriding any caller-supplied redirect mode. OAuth browser navigation is separate.
- `92479f3fa2c52c8d997f1022adb70d44ed8e668e`: `tests/registration-client.test.mjs` adds redirect-mode override and rejection tests.
- Owner terminal evidence: isolated Phase 9 Marketing worktree fast-forwarded to `92479f3fa2c52c8d997f1022adb70d44ed8e668e`, with clean status. Targeted `node --test tests/registration-client.test.mjs` in `node:24.18.0-alpine` using read-only mount/container, `--network none`, `--cap-drop ALL`, and `no-new-privileges`: **17 passed, 0 failed, 0 skipped, 0 cancelled**. No service restart, dependency installation, full regression run or production operation.

## Integration assessment (presence ≠ accepted live integration)

Released Control Plane contains OTP, Google OAuth, registration capability, saga provisioning, Core adapter, Core SSO, tenant membership/ingress checks, entitlement synchronization and billing handoff implementation. Marketing contains registration form/client, customer session, workspace readiness presentation and billing handoff. Previously accepted local evidence exists. Whether a real deployed email sender, live Chatwoot provisioned-user access, external providers and complete customer lifecycle function is separately unverified and must not be represented as operational.

## Current status and scope boundaries

Milestone A remains active, not closed. Existing Phase 8 acceptance is frozen. No Phase 9 PR or merge yet. No Core upstream edits, SMS Reseller reconnection, live transactions, new cloud deployment, secrets, customer data or infrastructure purchase. Preserve staging dependency exception expiry 2027-01-14T00:00:00Z or sooner on changed exposure/commercial access. Merchant Payments and In-Chat M-Pesa remain after Phase 11.

## Next consolidated action

Assess specific Marketing ↔ Control Plane ↔ Core contracts, identify a demonstrable integration defect before implementing another change, then run only related targeted acceptance. Final owner approval is required before any coordinated Phase 9 merge.

## Incremental A/B implementation — 2026-12-15

- CP `4733b9c331eb25dbf23ce73201abcc37e19c211b`: acceptance configuration and ownership assertions.
- CP `435a3e003b7c0a682d97fed82a702844e5f634d5`: guard unit tests.
- CP `428d0d38dd2fca84fe8487793681fcf4dbf1819b`: reuse subscription lifecycle policy in agent, inbox and feature entitlement checks.
- CP `ca5d6b8ea268eb073fafc68b4d1b83d0b28d0791`: targeted lifecycle unit tests.
- CP `d5ebd162d3d6b535a9b9e971b16d178861f3dc18`: disposable Docker topology assertions; not a launcher or proof of runtime isolation.

All new tests await execution. No new runtime acceptance claimed. Existing Marketing 17/17 evidence remains unchanged. A remains open: disposable runtime creation, guard integration, browser journey, recovery, sanitized evidence and cleanup remain outstanding. B independent source work started; customer mutation endpoints and UI not yet implemented. Proration, credits, cancellation effective dates, renewal and annual transition policies remain undecided; no new financial rules introduced. No production deployment, upstream Core changes, SMS reconnection or merge.

## Owner-authorized commercial policies — 2026-12-15
Same-cycle upgrades prorate remaining term and preserve renewal date; higher access requires verified settlement. Downgrades schedule at renewal with authoritative usage revalidation and withdrawal. Unused verified paid value may be credited once transactionally, without unrestricted wallet or automatic refund. Cancellation at paid period end with withdrawal and secure recovery. Monthly-to-annual starts on verified settlement with eligible unused monthly value applied. Customer-initiated renewal with idempotent reminders, no recurring charges. Existing registry prices, 30-day monthly term and annual anniversary rules remain authoritative.

CP b476feb49e7c1b62ac017f0c8b712cd8f7e8ae65 adds internal transition pricing; d13326faa30d0cec3828f730c99264f82b7e8328 adds focused tests. Nearest minor unit, ties upward. No tests executed this increment. No migration or API exposure yet. Quotes are calculations only, not durable payment authorization; settlement-time recalculation/locking, verified credit provenance and consumption, idempotency, role checks, usage, cancellation scheduling, reminders, UI and browser acceptance remain outstanding. Annual-to-monthly, simultaneous downgrade and annual conversion, conflicting scheduled changes and zero-charge upgrade handling require explicit safe resolution before exposure. A remains open; no additional A implementation this increment. No deployment or merge.

## Transactional foundation increment
CP cd22fa9a04b23f18cd950e2075e90a58a11688f0 and 40815c173ea6853be458ed993b3dd5f47dd620ce align pricing and fixtures with persisted metadata.billingCycle. CP 8116be667edfb86ce5c5813492bde81a0f570b4d adds internal remaining paid coverage arithmetic for successive payment intervals. It is not wired to the quote or settlement service and does not establish provenance or durable consumption. No new tests executed. Durable quotations, locking, payment integration, customer UI, and A launcher/browser runner remain outstanding. No migration, live transaction, deployment or merge.

## Dynamic commercial configuration — authorized Milestone B addition
Owner authorizes persisted prices, annual discounts, commercial allowances, drafts, scheduled publication, promotions/coupons, version binding, historical paid coverage protection and synchronized public catalog. CP f22ef1f0e3ce7d3c73bf7d75740893c5f2579af1 adds migration 024 immutable published price revisions seeded from cp_plans; 55a137fc6e4b62fab662896774b8aff291fa96e9 adds revision price, stable hierarchy and discount arithmetic; 4af0c737254ec886481acb403e393bbb68bd4d98 adds unit tests. No migration applied or tests executed. Existing runtime pricing remains unchanged; registry/revision publication, draft/admin authorization and CSRF, campaign persistence and atomic redemption, historical coverage binding, checkout integration, Marketing catalog/UI and A runtime acceptance remain outstanding. No new financial actions exposed. No deployment or merge.

## Admin API integration increment
CP bf0abbdc664a60c176809a2d211d6b9aec21ae4c adds authenticated revision history; c735a422a0e11403bc1e275cd3fee859d5948b3a adds origin-checked non-mutating pricing preview. Publication explicitly unavailable pending authoritative checkout and historical entitlement integration. No tests executed, migration not applied, no dashboard or public catalog integration yet. A unchanged. No deployment or merge.

## Connected dashboard and reservation integrity increment
CP 2097901e99f4f6a08495d926f243d6f683c6c620 connects the existing Plans view to authenticated revision history and server-side price preview, with publication explicitly unavailable. CP c1d6992f539bc0fd1060b1ef78da74aaf8dba1a3 moves registration plan price resolution into the tenant payment reservation transaction and uses the durable payment amount for Paystack initialization and the checkout response. CP aff1df51375e3ac3dc5f0a66c6d2364f966aff16 adds PostgreSQL regression coverage for catalog changes and provider amount consistency. Tests are committed but not executed. This is not yet revision-aware checkout or publication authorization. Historical entitlement snapshots, catalog integration, campaigns, customer transitions, and disposable onboarding acceptance remain open. No migrations, live payments, production deployment, upstream Chatwoot modifications, SMS reconnection or merge.


## 2026-12-16 — commercial and lifecycle implementation acceptance

Control Plane application candidate: `5ca9b213575468b665a7795eeda35499e91eed8c`, tree `fb9a199b16ef569a4e1f4da092a66f515cce3ea0`.
Marketing application candidate: `89fb18fa9b43514cfcc900ec083192cd13e65345`, tree `5d720d225b95d62a095bb2f59b929233abe32e66`.

- CP `9deb48a566dac26bc27e995e5954619cb9c8586f`: verified annual conversion credit reservation, exact transactional consumption and conservation constraints. No free wallet, cross-tenant credit, automatic refund or replay.
- CP `1fd3e425f366aa700c0827a2b37c0edd86333caa`: reviewed immediate pricing publication, authenticated same-origin Super Admin, immutable revisions, audited database transaction, disabled by default.
- CP `59d2353f98c3bb304995836ec13d367f0b26f9951`: revision assertion before provider contact, exact retry recovery and annual access beginning at verified settlement.
- CP `185e07b1730276a3bcee0d3147f3af9c930ef3f1`: scheduled UTC pricing, cross-tier availability protection, effective boundary and migration chain.
- CP `5911b181931b173007cf441ef1530fd9bfcde543`: end-of-paid-period cancellation, live tenant-admin checks, pending-payment fence, audit, Core sync withdrawal and later verified renewal.
- CP `5ca9b213575468b665a7795eeda35499e91eed8c`: legacy fixture alignment with existing stricter identity and access enforcement, not weaker production behavior.
- Marketing `e3256b95ba4aaaa3f3f28ba51d6c12e6f26f9951`: authoritative public pricing and version-bound billing, per-tier discounts, unavailable plan isolation and historical credit conservation validation.
- Marketing `89fb18fa9b43514cfcc900ec083192cd13e65345`: paid-period cancellation UI and ambiguous response recovery.

Evidence: isolated local PostgreSQL and Redis with Node 24.24.0, existing dependencies, and reconstructed application/deploy/scripts/tests/package tree checked against all 378 remote Git blob IDs (no mismatches). Control Plane npm test: **805 total, 784 passed, zero failed, 21 skipped**. Separately, native Nginx ingress fixture suite **18/18** and native Ruby fixture suite **11/11**, including all three Ruby skips. Neither fixture is a deployed or disposable real Chatwoot instance. Marketing billing-state tests **19/19**, targeted TypeScript strict checking and Astro template parser succeeded; the exact Astro 7.4.14 package-lock install is blocked offline with ENOTCACHED (zwitch 2.0.4 tarball unavailable). No full Marketing build/browser acceptance. CP hosted push workflow reported startup_failure; no equivalent Marketing push workflow run was returned. These do not constitute pinned release-runtime CI.

Outstanding: promotion definition/eligibility/reservation and atomic redemption integration, same-cycle transactional upgrades, scheduled downgrades with authoritative usage revalidation, idempotent renewal reminders, registration price-display/revision parity, actual disposable Core onboarding and channel/role/feature verification, exact Marketing build and browser journey, coordinated release acceptance and explicit merge approval. Publication capability remains disabled by default, and no real pricing publication, live payment, production migration, deployment, upstream Chatwoot edit, SMS Reseller connection or merge occurred. The source candidate is not Phase 9 closure.
