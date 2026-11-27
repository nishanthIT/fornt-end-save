# Admin security implementation and verification

## Contextual Security Center update — 18 November 2026

The existing `/security` page now uses grouped incidents and persistent account enforcement from the contextual security APIs. Its seven views cover Overview, Threat Detection, Anti-Scraping, Blocked Accounts, Investigations, Account Security and Settings. Real daily trends, active-account counts, analysis queue health and cleanup status come from the backend; missing metrics remain unavailable rather than becoming invented zeroes.

Investigations expose weighted signals, measured extraction, account warning acknowledgments, related incidents and administrator decisions. Client addresses remain masked until an administrator reauthenticates and records a reason to reveal one. Review, warning, block, unblock, warning-reset and policy changes require backend authorization and confirmation in the interface. Risk labels and colors use the stored backend severity, so configurable thresholds cannot disagree with hardcoded display thresholds.

The page refreshes every 15 seconds and on authenticated administrator socket events. Ordinary signed-in customer and employee screens also show current account warnings, an acknowledgment action and the support review link. Settings begin in monitor mode and keep ten-day ordinary telemetry retention fixed; permanent blocks have their own lifecycle. Legacy restrictions, scoped exceptions, session revocation and the immutable audit trail remain available under advanced controls.

Current checks:

- `npm run test:security`: **12 passed, 0 failed**, including safe rendering, real metrics, configured severity, bounded scores, validated policy changes, cookie/bearer behavior and request scoping.
- `npx tsc --noEmit -p tsconfig.security.json`: passed for the Security Center and its dependencies, including the monitoring health panel.
- `npm run build`: passed; the existing large-bundle warning remains (approximately 1.61 MB before compression).
- `npx tsc --noEmit -p tsconfig.app.json`: still reports **28 errors** in the previously affected `AddProduct.tsx`, `Chat.tsx` and `Shops.tsx` pages. No Security Center diagnostics were reported.
- Interactive browser/device QA has not been completed; no browser was available through the supported browser tools. Build and render checks do not substitute for that review.

Deploy the contextual backend migration and APIs before this admin build. The complete migration, detection, retention and rollout notes are in the [contextual Security Center report](../../product-A-backend/docs/contextual-security-center.md). No production deployment is represented by these frontend checks. The October evidence below remains historical; its event-count UI, ten-second polling and dependency-scan results are not a description of the current contextual release.

## Historical verification — October 2026

Verified locally on 29 October 2026. No production deployment or credential rotation was performed.

## Implemented

- `/security` is restricted to platform administrators in routing and navigation. The backend independently authorizes every security API.
- Security Center shows eight overview metrics, paginated/searchable/filterable events, UTC date ranges, account activity, related incidents, source IP/user agent, evidence, current restrictions and investigation history.
- Authorized administrators can apply/lift/change account or IP restrictions, revoke customer/employee sessions, add expiring scoped exceptions, edit bounded policy values, add notes and mark events reviewed/resolved. Mutations require password reauthentication, a reason and an action confirmation. Reauthentication tokens stay in memory, expire visibly, and are cleared when the backend rejects them.
- Alerts refresh through the authenticated Socket.IO admin room with ten-second polling as fallback. The audit tab shows action hashes and the backend's integrity-verification result.
- Bearer credentials are memory-only; legacy `auth_token` browser storage is cleared. All API fetches include same-site HttpOnly cookies, and Axios attaches bearer credentials only to the configured API. Synthetic `Bearer null`/`Bearer undefined` headers are removed so reloads can use the cookie. Explicit invalid bearer credentials are preserved for server rejection.
- Account changes and logout clear query caches and socket state. Production console logging is disabled; development logger redacts credentials and Axios request/response objects.
- Supplier product-ID selection uses sequential cursor pages; transfers use batches of at most 500. News and advertisement management follow bounded `hasMore` pages, stopping on authorization or rate-limit errors rather than silently truncating records.

## Verification

- Production Vite build: passed. The existing large-bundle warning remains.
- Node security/render tests: **10 passed, 0 failed** (eight Security Center/session/request/redaction/pagination cases plus two existing moderation render cases).
- Offline credential-scanner tests: **3 passed, 0 failed**.
- Full TypeScript check: **28 existing errors** in legacy AddProduct, Chat and Shops. A pristine HEAD checkout at `8f5f090` reports the same diagnostics after normalizing line numbers; this work adds none. The full check is not reported as passing.
- Dependency audit after targeted compatible updates: **11 findings: 0 critical, 2 high, 7 moderate, 2 low**. Remaining high packages are Vite and Zod; the audit recommends major upgrades, which were not forced into this security patch. Serve production `dist` using a production static host, not a public Vite development server. `dependency-audit.json` contains the detailed scan before the final brace-expansion patch; `dependency-final-update.txt` records the final count.
- Admin source/history credential scan: **0 findings**, 375 historical blobs scanned. This heuristic scan supplements provider scanning; it is not proof that no secret exists.

Evidence: [verification.json](evidence/security/verification.json), [frontend tests](evidence/security/frontend-tests.txt), [build](evidence/security/build.txt), [typecheck](evidence/security/typecheck.txt), [baseline typecheck](evidence/security/typecheck-baseline.txt), [dependency summary](evidence/security/dependency-final-update.txt), [secret scan](evidence/security/secret-scan.json).

## Deployment and rollback

Deploy the backend migration, security APIs, trusted origin configuration and Socket.IO cookie authentication before this frontend. Include the admin's exact origin in `CORS_ALLOWED_ORIGINS` and allow `X-Security-Reauth`. Keep the admin and API under the same site over HTTPS: `SameSite=Lax` cookies cannot restore an authenticated session after a reload of a cross-site installation. Such installations must sign in again after reload until a separately reviewed cookie deployment change is made. Native app token storage is unchanged.

Build with the intended `VITE_API_BASE_URL` and deploy the generated `dist` directory. Configure the static host's CSP, frame protection, HTTPS and no-sniff headers; backend headers do not automatically protect separately hosted HTML. Smoke-test login, page reload, logout, chat events, catalogue transfer and admin reauthentication after deployment. No hosted-browser smoke test was performed here.

Rollback the frontend to the preceding build if needed; backend security authorization must remain enabled. Existing browser bearer tokens are removed intentionally, so users may need to sign in again. Preserve the backend audit trail and additive security tables during rollback.

## CI and outstanding blockers

Each repository now has `.github/workflows/security.yml` with independent secret/history scanning, dependency auditing, CodeQL security analysis and appropriate local tests/builds. Workflows were parsed locally; GitHub-hosted runs were not executed. CodeQL on private repositories requires the appropriate GitHub security entitlement. Known dependency findings and the mobile repository's historical credentials intentionally leave the corresponding gates failing until resolved; there is no ignorelist.

The historical mobile `env` blob `a2f540a62799` contains database, JWT and mail credential material. Redacted evidence is in `paymi_v2/docs/evidence/security/secret-scan.json`. Rotate/revoke those credentials through their providers before relying on cleanup. The backend scan skipped four oversized files, which need a dedicated offline/provider scan. Removing tracked environment files does not revoke exposed values or remove Git history.
