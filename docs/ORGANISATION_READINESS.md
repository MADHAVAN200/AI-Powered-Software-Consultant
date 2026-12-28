# Organisation readiness review

Updated 1 December 2026. **Not ready for production organisational handover.** This is a useful local prototype for project records and AI-assisted drafting. Source/configuration review and targeted tests do not constitute a penetration test or compliance certification.

## Actual capability

| Area | Implemented | Not established |
| --- | --- | --- |
| Application | React/TanStack Start, Express, Python FastAPI, local SQLite | Production hosting and operational acceptance |
| Requirements/documents | Saved requirements, stories, criteria, documents and artifacts; AI drafting | Transactional integrity across every older workflow |
| Architecture/database/API | Saved descriptions and heuristic checks | Live system introspection or formal verification |
| Repository | Local records plus authenticated GitHub metadata/PR snapshot sync | OAuth installation, webhooks, clone/index or scheduled sync workers |
| UI/UX | Saved screens and audits | Live accessibility/browser/Figma scanning |
| Tests | Saved cases, runs and defects | A real test runner; random execution simulation was disabled |
| Risks/team | Saved risk and RACI records | Compliance certification or identity provisioning from team-directory rows |
| Knowledge/assistant | SQLite record search, requirement and owner links, private chat history, cited Groq answers and local fallback. Repeat with `node tests/assistant-live-smoke.mjs`. | Organisation-specific answer review, load testing and approval for provider data sharing |
| Other apps | Jira Cloud issue snapshots with encrypted credentials | Live account acceptance; Slack/cloud-monitoring and other connectors |

Entering a repository URL does not connect an app. Previous Supabase/Postgres/RLS, edge-hosting and webhook-signature README claims did not match the implementation.

## Implemented fixes

- Replaced nine fixture-heavy module dashboards with project-scoped SQLite views supporting lists, search within loaded records, add/edit, empty/error states and saved consultations. Demo charts, fixed security outcomes and integration badges are no longer presented as measured facts. These screens are intentionally simpler; former demonstration widgets were not all working features.
- Removed automatic demo seeding and runtime fixtures. Existing database rows were preserved. Previously seeded samples can still appear until reviewed by an administrator.
- Replaced browser-visible role passwords and forgeable mock tokens with SQLite accounts, salted password hashes and hashed random sessions with expiry/revocation. Added account and membership provisioning scripts.
- Added Express project membership checks, cross-project record guards, role restrictions and user-scoped TanStack SQL queries. Client accounts are read-only. Project Managers are workspace administrators across all projects; this is not multi-organisation isolation.
- Added allowlisted record tables/fields, numeric/JSON validation, parent-project checks and SQL identifier validation. User values are parameterized.
- Unified core schema initialization and database configuration; added WAL/busy-timeout handling and frontend initialization coordination. Docker mounts the same SQLite volume into both Node services. Migration errors are no longer indiscriminately swallowed.
- Removed invented telemetry defaults from new schemas and major write handlers. New record inserts explicitly use NULL for missing measurements on older schemas too. New projects have no seeded quality-score row.
- Replaced fabricated certification/arbitration/stress-test output with persisted heuristic reviews over actual records. Empty input reports no data. Simulated test execution now returns HTTP 501 without writing fake results.
- Added bounded stored-project context and persisted consultation history, model-call timeouts and real session forwarding to the Python service.
- Restricted production CORS, reduced production error disclosure, excluded secrets/database files from Docker build contexts, synchronized project switching and separated browser session code from server SQLite code.

Labels, role/permission contracts, prompts, solver rules and style tokens remain source code. They are not business records. Secrets and deployment addresses remain environment configuration rather than plaintext database data.

## Required fixes before release

### P0: deployment blockers

1. **Dependency remediation completed; ongoing scans required:** both npm trees report zero known advisories after compatible updates, Zod 4 migration and patched transitive dependency overrides. Vite/TanStack/Nitro are aligned and verified with Node 24. Python dependencies are pinned and scanned with no known vulnerabilities. These results do not establish absence of application vulnerabilities.
2. **Production runtime implemented; deployment acceptance pending:** Docker now builds the Nitro Node server, uses non-root users and keeps backend/AI ports private. The built Node server passed isolated HTTP acceptance tests. Local Docker acceptance passed on 1 December: all three services healthy and non-root, shared SQLite, frontend HTTP, graceful backend exit and restart persistence. The organisation's HTTPS proxy/network/volume configuration still needs acceptance. See [operations](OPERATIONS.md).
3. **Complete authorization/validation review:** older controllers still have uneven validation and multi-step writes. Review every endpoint for object, parent-child, role and organisation boundaries and test the full matrix. Existing improvements are not an exhaustive security audit. [OWASP recommends checks on every request](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
4. **Local identity lifecycle implemented; organisational acceptance required:** account administration, invitations, password changes/recovery, deactivation, role/membership changes, session revocation, authenticator MFA and one-use backup codes are implemented. Permission and identity changes are audited in SQLite. Mandatory MFA is configurable by role; Compose defaults to project managers. Local accounts were selected for this deployment; SSO is deferred. Approve the identity-verification and emergency recovery procedure. Project Managers remain workspace-wide administrators.
5. **AI data policy:** SQLite storage is local, but AI requests send project context to Groq. Approve permitted data, processing/retention terms, redaction, budgets and whether a self-hosted model is needed. Treat stored text as untrusted. Prompt instructions alone do not eliminate prompt injection. Human review remains necessary for generated outputs.

### P1: reliability and integrations

6. **Legacy integrity remediation implemented for selected workflows:** versioned migrations add parent/project guards, deletion cascades and duplicate-code prevention for new writes. Isolated transactions protect document snapshots/restores, requirement versions, table/column replacement and generated record batches. Persisted sequences replace count-based record codes. Legacy tables use integrity triggers where rebuilding existing tables would risk data. The original check found 29 duplicate-code groups. On 30 November, a verified SQLite backup and atomic reconciliation renamed 23 records, preserving all IDs and retaining one original code per group. An in-database mapping records every change. The remaining six groups were resolved after inspecting reference text and timestamps: every reference predates the later duplicate. Original codes remain on the original records, later duplicates received unused codes, and historical text remains unchanged. The final integrity check has no findings. See [integrity report](legacy-integrity-review.json). These fixes do not establish transactional coverage of every older endpoint.
7. Add backups, retention, encrypted storage and exercised restore procedures with defined RPO/RTO. Use SQLite backup mechanisms or coordinated snapshots; copying only a live database file can omit WAL contents. Test disk-full, restart and lock-contention scenarios. A consistent SQLite backup command and committed-WAL recovery test are now included; a deployment restore drill and managed retention remain required.
8. Extend the implemented GitHub/Jira connectors only as organisational requirements demand: least-privilege OAuth/app installation, signed webhooks, incremental reconciliation, scheduled retries and token revocation workflows.
9. GitHub and Jira read-only manual sync are implemented with encrypted credentials, bounded pagination, persisted provenance/status/errors, atomic snapshots and crash-expiring concurrency leases. Live public GitHub acceptance passed against MADHAVAN200/AI-Powered-forecasting-inventory-and-optimization-system (repository plus one PR, persisted snapshot and repeat sync). Private credentials, Jira live acceptance, large datasets, scheduled incremental sync, OAuth and webhooks remain unverified or unimplemented. See OPERATIONS.md.
10. Express now logs structured request/error events with server-generated request IDs and route templates; raw URLs, queries, headers, bodies and error messages are omitted. Backend graceful shutdown and a database-aware readiness probe are implemented and tested. The handover checklist includes incident actions. Deployment monitoring/alerting and tamper-resistant external audit retention remain required.

### P2: maintainability/product completeness

11. Fix legacy lint debt. A GitHub Actions workflow now gates installs, audits, typecheck, tests, production build and Python checks; hosted CI has not run yet. The earlier lint run had 8,756 findings before selected-file formatting.
12. Replace generic technical record editors with domain forms, stronger business validation, full-dataset pagination/search and archive/delete policies. Current record lists are explicitly capped at 500. Add accessibility/E2E coverage.
13. Reconcile legacy quality aggregates: AI scores are opinions, not measured compliance; absent dimensions must remain different from measured zeros. Some legacy aggregates still use zero placeholders. Validate solver assumptions against known-positive/negative fixtures.
14. Review previously seeded data and provenance before evaluation. Standalone legacy seed scripts and mock-token feature scripts are not normal startup or the acceptance suite. Do not run them against organisational data. Existing sample rows have not been automatically deleted.

## SQLite fit

SQLite is credible for a single-host internal application with modest write concurrency. Browsers should use the server; they should not open the database through a shared drive. Keep database/WAL files on local persistent storage. SQLite permits one writer at a time: benchmark representative workloads rather than promising a fixed user count. Write-heavy, horizontally scaled or multi-host high-availability systems may need a client/server database. See [SQLite appropriate uses](https://www.sqlite.org/whentouse.html).

Both Node services can share the local file with WAL. Deploying them on different hosts sharing NFS/SMB is not the recommended topology. Multiple independent organisations also require explicit tenant isolation, beyond current project membership.

## Verification

- Clean root npm install under Node 24, TypeScript typecheck and complete Nitro production build passed; large client chunks remain.
- 40 isolated integration tests passed, including identity lifecycle, MFA/recovery replay prevention, concurrent numbering and rollback after injected write failures, as well as encryption, host validation, pagination, redacted provider errors, response limits, role/project isolation, repeat sync, failed-sync snapshot preservation and concurrency leases.
- Built-server HTTP smoke passed: sign-in, Secure/HttpOnly/SameSite cookie attributes, no credential in the response, cross-origin CSRF rejection, authenticated SQLite project creation, connection listing, account directory, concurrent document edits, version restore/deletion and sign-out revocation.
- Python dependency scan, service import and compilation passed. A disposable SQLite backup test verifies committed WAL data and no-overwrite behavior.
- Earlier browser smoke covered record creation/persistence. Visual re-verification of this pass was blocked because Computer Use could not determine the local browser URL safely; it is not claimed as passed.
- Actual organisational HTTPS termination, live GitHub/Jira credentials, load, SSO and an operational restore drill remain unverified. Deterministic connector tests are supplemented by the public GitHub live smoke; private GitHub and Jira remain unverified.
- Existing record IDs and credentials were preserved; 29 duplicate record codes were renamed with a verified backup and an in-database change mapping. No external provider data was modified.
- Seven reconciliation tests passed: dry-run/idempotence, backup preservation, ambiguous-reference blocking, project isolation and rollback on injected failure.

**Decision:** proceed with controlled acceptance testing after configuration, not unconditional production handover. Complete the remaining access-control/transaction review and operational acceptance before broad use. [Setup and runbook](OPERATIONS.md).

[Handover acceptance checklist and incident actions](HANDOVER.md) records the remaining deployment and data-owner evidence.

The current pass also exercises create/read/update and permission boundaries across every table in the nine generic stored modules. This is API/storage coverage, not complete visual or feature acceptance. A restore drill on a disposable copy verified 49 tables and 557 records, exact restored contents and writable/reopened storage. Quality recomputation and dashboard averages now preserve absent scores as null and genuine zero scores as zero.

Container testing found and fixed a native SQLite/glibc mismatch. Both Node images now build SQLite from source against the runtime base and bundled Node headers, with a build-time load check. `tests/container-smoke.mjs` verifies non-root execution, shared volume reads, graceful backend stop and persistence after restart. This passed locally on 1 December; hosted CI has not yet run. See [module-by-module evidence](MODULE_VERIFICATION.md).

The user requested pausing Docker work. Jira demo acceptance is covered by isolated API and built-server tests; it does not establish live Jira acceptance. Team measurement validation and a non-container HTTP health probe were added. See [remaining acceptance requirements](HANDOVER_REMAINING.md).
