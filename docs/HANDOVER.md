# Organisation handover acceptance

Status: 1 December 2026. Engineering checks below are local evidence, not deployment approval. Do not treat unchecked acceptance items as passed.

## Verified engineering controls

- [x] Local account lifecycle, session revocation and configurable authenticator MFA.
- [x] Scoped project access and automated isolation tests.
- [x] Atomic writes and injected-failure rollback tests for selected legacy workflows.
- [x] Backup-backed reconciliation of 29 duplicate codes without changing IDs or other fields.
- [x] Public GitHub live snapshot/repeat-sync acceptance with the supplied replacement repository.
- [x] Structured redacted request logs and server-generated request IDs.
- [x] Backend shutdown drains HTTP requests before closing SQLite; forced deadline exits unsuccessfully.
- [x] Database-aware `/api/v1/ready` probe used by Compose; `/api/v1/health` remains process liveness.

## Acceptance that needs the deployment or record owner

| Item | Required evidence | Responsible role |
| --- | --- | --- |
| Legacy code reconciliation | Completed: all six remaining references predated later duplicates; final integrity check clean | Verified locally |
| HTTPS deployment | Cookies, origin/CSRF checks and private backend ports verified through the actual proxy | Operations |
| Container runtime | Local acceptance passed: non-root images, health checks, shared volume, graceful stop and restart persistence; repeat on target host | Operations |
| Identity | Two designated administrators; enforced MFA; invitation, offboarding and emergency recovery drill | Workspace administrator |
| Jira/private GitHub | Least-privilege credentials, sync, expiration/revocation and failure recovery exercised | Integration owner |
| Recovery | Encrypted off-host backup, key backup, retention and timed restore drill meeting agreed RPO/RTO | Operations |
| Monitoring | Alert receiver, readiness alerts, error-rate alerts, disk/backup-age alerts and protected audit retention | Operations/security |
| AI processing | Approved provider, permitted data, retention and spending limits | Data/security owner |
| Capacity | Representative users, record counts, concurrent writes and provider volumes tested on target host | Operations |
| Security acceptance | Remaining endpoint/business validation review and independent assessment | Security owner |

## Incident actions

- For readiness failures, stop sending traffic to the unhealthy instance; check disk space, volume permissions and database availability. Never delete WAL files to clear a lock.
- For repeated write locks, inspect long-running requests and workload concurrency. Keep the SQLite file on local disk, with one frontend and one backend initially.
- For credential exposure, revoke sessions or provider tokens, replace the affected credentials, and review protected logs. Do not replace the encryption key casually: it protects connector credentials and MFA secrets.
- For a failed upgrade, stop services and follow the database restore runbook in OPERATIONS.md. Preserve the failed database and its WAL/SHM companions for diagnosis; restoring an old image alone does not undo migrations.
- For a forced shutdown (exit 1), inspect the interrupted workflow and sync lease before retrying. An uncommitted SQLite transaction rolls back; upstream requests may need a retry after the lease expires.

The backend drain deadline is 25 seconds; Compose allows 35 seconds before forcing the container to stop. A provider sync interrupted during a restart retains the previously committed snapshot. The backend readiness probe checks database/schema readability; it does not certify writable disk capacity or upstream provider health.

Local restore drill passed against a fresh backup of the current database (49 tables, 557 records). Production RPO/RTO, encrypted off-host retention and disaster recovery still need deployment evidence. Jira live acceptance cannot run because no test account is available.

On 1 December, local Docker runtime acceptance passed for all three services. SQLite native modules are compiled against the runtime base to prevent the glibc compatibility failure found during this check.
