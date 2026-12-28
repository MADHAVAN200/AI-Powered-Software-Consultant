# Remaining organisational acceptance

Updated 1 December 2026. Docker work is paused at the user's request. The Jira demo is available without a provider account; it is not evidence of a live Jira connection.

## Jira demo

Select a project, open Requirements, and select the **Jira** button next to search. A Project Manager can choose **Load demo issues**. Three explicitly labelled samples are written to `jira_demo_issues` and displayed from SQLite. Repeated loads do not duplicate them. **Remove demo issues** deletes only that project's demo rows. Real connection credentials, imported snapshots and local requirements remain separate. No provider requests or account credentials are needed.

The small fixture file is intentional, user-requested demo content, loaded only on explicit action. It is not an automatic startup seed or a substitute for real business data. Live Jira still requires an organisation test site, project and read-only account.

## HTTPS: what is still needed

- An organisation-controlled hostname and a server to host the application.
- A trusted TLS certificate and reverse proxy that sends traffic to the frontend, preserves the public Host/Origin, and keeps backend/AI ports private.
- `FRONTEND_URL` set to the actual HTTPS origin; the same SQLite path available to both Node services, with restricted filesystem access.
- Verification through that actual origin: sign-in, Secure/HttpOnly/SameSite cookies, rejected cross-origin writes, sign-out revocation and recovery/MFA flows.

Local production HTTP tests cover the application controls. They cannot prove the organisation's DNS, certificate, firewall or proxy configuration.

## Alerting: what is still needed

Set `FRONTEND_URL`, `BACKEND_URL` and `AI_SERVICE_URL`, then run `node scripts/check-services.mjs` from the trusted host/network. It returns redacted JSON and exits nonzero if any service is missing, unhealthy or unreachable. No container runtime is required. The command is tested against healthy and failing HTTP endpoints.

Operations must connect this status to an existing monitoring scheduler and an owned alert destination. Define the on-call recipient, repeated-failure threshold, escalation and recovery notification. Also monitor disk capacity, backup age, backup failures and protected audit-log retention. No email, chat notification or external monitoring service has been configured or contacted.

## Full browser workflows: what is still needed

Run the application through its intended HTTPS origin in supported browsers. Exercise every role: project selection; module list/add/edit/search and error recovery; requirements/document versions; account invitation, MFA and recovery; Jira demo load/remove; GitHub connect/sync/disconnect; exports and responsive layouts. Verify keyboard navigation, focus, labels, validation errors, empty states and expired sessions.

API tests cover all nine generic module groups (22 tables), access boundaries and selected legacy workflows. Built-server tests exercise authentication, document concurrency/restore, quality recomputation and Jira demo server functions. These are not equivalent to clicking every screen. Visual acceptance remains unverified.

## Independent security acceptance: what is still needed

An authorised reviewer needs an agreed test environment, scope, role accounts and data-handling rules. Review object-level authorisation, session/MFA recovery, CSRF/XSS, injection, provider URL/credential handling, rate limits, dependency/container findings and backup/host access. Record findings, owners and retest evidence before sign-off.

Automated security tests and package audits provide evidence, but the implementation's author cannot label them an independent assessment or guarantee a flaw-free application.
