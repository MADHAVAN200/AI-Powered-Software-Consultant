# Deployment and connections

This application is a single-organisation, single-host SQLite deployment. Project Managers are workspace-wide administrators. Do not host unrelated organisations in the same database. Complete the acceptance checks below before handing it over.

## Runtime

Use Node 24 LTS and Python 3.11. The machine used for development had Node 22.11, which is too old for the updated build tools. Install from both committed npm lockfiles (`npm ci` and `npm --prefix backend ci`). Python dependencies are pinned in `ai_service/requirements.txt`.

`npm run build` produces a Nitro Node server. `npm run start:production` starts `.output/server/index.mjs`; `npm start` remains the local development launcher. Docker uses the production build and non-root service accounts. Compose publishes only the frontend on `127.0.0.1:8080`. Place an organisation-managed HTTPS reverse proxy in front of it, preserve the public Host/Origin, and set `FRONTEND_URL` to that HTTPS origin. The production session cookie requires HTTPS. Do not publish Express or Python ports to users.

Both Node services require the same absolute `DB_PATH` on local persistent storage. Keep one frontend and one backend instance initially; SQLite is not a shared network filesystem database. Validate service-account access to the volume before startup. Set `BACKEND_URL` for both frontend and Python, and `AI_SERVICE_URL` for Express. Credentials must stay outside `VITE_*` variables and source control.

## GitHub and Jira

1. Generate an encryption key with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Set `INTEGRATION_ENCRYPTION_KEY` in the backend environment. Store this key in the organisation's secret store, separately from SQLite and its backups. Do not regenerate it at each restart. The same key also encrypts MFA secrets; replacing it without a migration makes existing connectors and authenticators unreadable.
2. Sign in as a Project Manager and select the intended project.
3. Under Repository, connect GitHub using no token for a public repository, or a fine-grained token restricted to a private repository, with Metadata and Pull requests read access. The provider may require organisation approval. GitHub Enterprise hosts are not supported in this release.
4. Under Requirements, connect Jira using the exact `https://SITE.atlassian.net` origin, a project key, service-account email, and an unscoped Jira Cloud API token with Browse Projects access. Scoped API tokens use a different gateway and are not supported yet; neither is Jira Data Center.
5. Click **Verify and save**, then **Sync now**. Verification checks provider access; it does not populate a complete snapshot. Sync fetches repository metadata/PRs or Jira issues and atomically replaces the saved snapshot after all pages succeed.

Imports are read-only and separate from locally authored requirements/repository records. No issue or pull request is created or modified at the provider. There are no automatic background syncs, OAuth installations, signed webhook handlers, code cloning or embeddings in this release. The UI reads saved SQLite snapshots and reports the last successful sync. Each project can have one connection per provider.

Timeouts, denied access, rate limits, invalid pagination and over-limit responses retain the previous snapshot. Sync is capped at 50 pages of 100 records; large repositories/projects require a future incremental sync implementation. A database lease prevents concurrent syncs and expires after 90 seconds following a crash. Credentials use AES-256-GCM authenticated encryption bound to project/provider. APIs never return them. Connections can be replaced to rotate credentials or disconnected to remove the saved credential and snapshot. Revocation at the provider is a separate administrator action.

Provider references: [GitHub pull requests API](https://docs.github.com/en/rest/pulls/pulls), [Jira enhanced issue search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/), [Atlassian API token types](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account).

## Local accounts and identity lifecycle

Create the first administrator with `scripts/create-account.mjs` using a temporary `ACCOUNT_PASSWORD` of 15–256 characters. Clear that environment variable afterwards. Subsequent administration is available at `/account`: invite users, change roles, disable accounts, revoke sessions, issue recovery tokens and manage project membership. Team-directory records do not grant access. Removing membership also transfers a project owned by that user to the acting administrator, so ownership cannot retain access. Administrators have workspace-wide access regardless of membership.

Invitations and recovery tokens expire after 30 minutes, are stored only as hashes, and are displayed once. Deliver them privately after verifying the recipient. Users enter the token at `/recover`; do not put tokens in URLs. Issuing recovery revokes current sessions and blocks password login until recovery completes. An expired token requires a newly issued token. Password changes, recovery, role changes, disabling and membership changes revoke sessions. Self-disable/self-demotion and removal of the last active administrator are blocked.

Set `MFA_REQUIRED_ROLES` to comma-separated role names. Compose and the example environment default to `project_manager`; an existing environment without this setting does not automatically enforce MFA. Mandatory MFA requires a valid 64-hex-character `INTEGRATION_ENCRYPTION_KEY`. Users sign in and enroll through Account and security before accessing project data. Enter the displayed secret in an authenticator and confirm a code. Save the ten backup codes securely: they are displayed once and each can be used only once. Confirmation revokes existing sessions. Used authenticator time steps cannot be replayed. Recovery still requires a second factor when MFA is enabled.

For emergency recovery, an authorised host operator can run `node scripts/recover-account.mjs EMAIL`. Only if all second factors are lost, after independently verifying identity, use `node scripts/recover-account.mjs EMAIL --reset-mfa`. This removes MFA, issues a one-use recovery token, revokes sessions and records an emergency audit event. Mandatory roles must enroll again. Protect host/shell access: it can override application controls. Security events are append-only through application database triggers, not tamper-proof against a database owner; export them to protected central logging for stronger retention.

## Database migrations and integrity

Startup applies idempotent schema initialization and versioned migrations in SQLite transactions. Back up before upgrades. Parent/project guards and code uniqueness triggers protect new writes without deleting existing legacy data. Multi-step writes use isolated connections with `BEGIN IMMEDIATE`; a per-process queue limits competing writers, and SQLite arbitrates between the two Node services. Keep provider calls outside transactions.

Run `node scripts/check-integrity.mjs` with the deployment DB environment to perform a read-only integrity, orphan and duplicate-code check. It exits nonzero on findings. The original workspace review found 29 duplicate-code groups. All 29 groups are now resolved; the final six were resolved using historical reference timestamps. See `docs/legacy-integrity-review.json`. Preserve IDs and establish a reference mapping before correcting legacy codes. The application does not automatically recode or delete existing records.

## Backup and recovery

Run `python scripts/backup-sqlite.py SOURCE_DB NEW_BACKUP_FILE` against the actual absolute DB path. The command uses SQLite's backup API, includes committed WAL data, checks integrity, and refuses to overwrite an existing backup. Protect backups with filesystem permissions and encrypted off-host storage; they contain account hashes and project data. Back up the integration encryption key separately. Set retention and recovery objectives with the organisation.

For a restore drill, stop both Node services, preserve the current DB and its WAL/SHM companions together in a recovery directory, and restore the validated backup to the configured DB path. Do not mix a restored database with old WAL/SHM files. Restore the correct encryption key, apply service-account ownership, restart the backend before the frontend, and verify accounts, project membership, representative records and connection snapshots. Revoke restored sessions if returning to an earlier recovery point. The automated backup test validates committed-WAL recovery on a disposable database; it is not a substitute for a deployment-specific restore drill.

## Acceptance requirements

- Run clean installs, dependency audits, typecheck, tests and production build in CI and the deployment environment.
- Verify actual GitHub/Jira credentials and permissions against a test project, including expiration/revocation and large datasets. Current automated tests use deterministic provider responses, not live organisational accounts.
- Validate HTTPS, cookies, CSRF rejection, access controls and logout through the actual reverse proxy.
- Approve and exercise the local-account lifecycle and MFA recovery process below. SSO is deferred by choice.
- Set up monitored backups, restore drills, logs/alerts, secret rotation, retention and AI-provider data approval. Imported connector records are not automatically sent to the AI provider.
- Complete load testing, a security review and remediation of legacy workflow transaction/error-handling gaps before broad production rollout. Existing lint debt and limited domain-specific forms remain.

The npm audit and Python scan results describe known package advisories at scan time. They do not certify that the application is vulnerability-free or compliant.


## Duplicate-code reconciliation

Run `python scripts/reconcile-record-codes.py ABSOLUTE_DB_PATH --report NEW_PLAN.json` for a read-only plan. The tool conservatively scans stored text for references to duplicate codes and blocks ambiguous groups. It retains the oldest record (ID breaks ties), assigns unused codes to the others, and never deletes records or changes IDs. It cannot inspect references outside this database; review external exports before deployment.

Apply reviewed safe changes with `--apply --backup NEW_BACKUP.sqlite3 --report NEW_REPORT.json`. A SQLite writer lock prevents intervening writes; a separate read connection creates and validates the backup before changes. All code changes and the `record_code_reconciliation` mapping commit together. Existing backups/reports are never overwritten. Protect the backup and report with the same filesystem controls as the database. Run the integrity check afterwards. Resolve blocked references explicitly; do not globally replace code strings in historical documents.

The local 30 November run renamed 23 records. Its backup is `backups/pre-code-reconciliation-2026-11-30.sqlite3`; its private mapping/report is `reconciliation-applied-2026-11-30.json`. Both are excluded from Git. The remaining four requirement groups and two story groups were subsequently resolved using historical reference timestamps; see the latest reconciliation evidence below.

## Live GitHub acceptance

Run `node tests/github-live-smoke.mjs OWNER REPOSITORY` for an opt-in read-only provider test using a disposable SQLite database. For private repositories, set `GITHUB_TEST_TOKEN` securely in the process environment; never pass it on the command line. The test exercises connection verification, real sync, stored snapshot equality and repeat sync without duplicates. It does not modify the provider or the user's project database. Public GitHub is subject to anonymous API rate limits.

On 30 November 2026, this passed for `MADHAVAN200/AI-Powered-forecasting-inventory-and-optimization-system`, returning one repository and one PR. This does not validate private-token permissions or Jira. The regular CI suite remains deterministic and does not depend on live GitHub availability.

## Health and shutdown

Monitor backend `/api/v1/ready` for database/schema readability (200 ready; 503 unavailable). `/api/v1/health` is only process liveness. Both are internal endpoints. SIGTERM/SIGINT stop accepting requests, drain active HTTP work, then close SQLite. The 25-second deadline exits with code 1 if work stalls; Compose allows 35 seconds. Verify stop/restart through the deployment supervisor. See [handover acceptance and incident actions](HANDOVER.md).


## Latest reconciliation and restore evidence

All 29 duplicate groups are now resolved. The final six had historical references written before the later duplicate records existed. The tool retains the original code in this case, records timestamp evidence, and renames only later duplicates. Missing or conflicting chronology still blocks automatic repair. See the private `reconciliation-chronology-applied.json` mapping and `backups/pre-chronology-reconciliation-2026-11-30.sqlite3` backup. The final read-only integrity check returned no findings.

Run `python scripts/restore-drill.py ABSOLUTE_DB_PATH` to create a fresh consistent backup, restore it in a temporary directory, compare every table, validate integrity/foreign keys and exercise write/reopen. This never replaces the live database. The local run verified 49 tables and 557 records. It does not measure off-host recovery time.

Run `node scripts/check-stack.mjs` to check all three container health states. It emits redacted JSON and exits nonzero on missing/stopped/unhealthy services. Connect this exit status to the organisation's alerting system; this command alone does not send alerts. CI now contains a separate container build/start/health acceptance job, not yet executed by the hosted runner.

## Container acceptance evidence (1 December 2026)

Local build/start acceptance passed for all services. Run `node tests/container-smoke.mjs` only against the `acceptance` or `aristotle-acceptance` Compose project; it refuses other projects before making changes. It creates a disposable probe record, verifies shared SQLite reads, stops/restarts both Node services, verifies health and persistence, and removes the probe record. Never point it at production. Both Node Dockerfiles compile SQLite using the image's Node headers and runtime libraries, preventing an incompatible prebuilt native binary from passing the build.
