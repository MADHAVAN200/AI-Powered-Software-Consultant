# Aristotle | AI-Powered Software Consultant

Aristotle is an AI software consultant for teams managing the software development life cycle (SDLC). Connect requirements engineering, software architecture, API design, test cases, risk analysis and project documentation in one workspace.

A prototype for software-project records in SQLite and AI-assisted drafting. **Not ready for production organisational handover.** See [the readiness review](docs/ORGANISATION_READINESS.md) for findings and release blockers.

## Architecture and limits

Browser → TanStack Start server functions → Express REST API → local SQLite.
Some document/project functions access the same SQLite file directly. Python FastAPI supports requirements-generation workflows. AI features use Groq: local storage does not mean fully offline processing.

Repository URLs and architecture/API records are descriptions. GitHub repository/PR and Jira Cloud issue imports are implemented as read-only, project-scoped SQLite snapshots. See [connection setup](docs/OPERATIONS.md). Constraint reviews are heuristics over saved records, not certification or live scans. No test runner is configured.

## Local setup

Run from the repository root with Node 24 LTS and Python 3.11:

```powershell
npm ci
npm --prefix backend ci
python -m pip install -r ai_service/requirements.txt
```

Create root `.env` from `.env.example` if none exists. Node loads `backend/.env` first when present, otherwise root `.env`; process environment takes precedence. Relative DB paths in env files resolve relative to that file. The legacy `backend/.env` setting `DB_PATH=../db.sqlite3` still resolves to the repository database. In deployment set the same absolute `DB_PATH` for both services. Set `APP_ROOT` if launching outside the root/backend directory.

`BACKEND_URL` is the Express origin without `/api/v1`. `AI_SERVICE_URL` points to Python. `GROQ_API_KEY` is optional for record management and required for model calls; never put it in a browser-visible `VITE_*` setting. Python's `BACKEND_URL` must reach Express for session validation.

The Assistant searches saved project records and follows requirement links. It uses the configured model when available. Set `ASSISTANT_LOCAL_ONLY=1` on the backend to keep Assistant questions and results local. Other AI features have their own configuration. Local results show selected excerpts, so a missing match does not prove that a record is absent. Conversation history is scoped to the signed-in account and role. Earlier consultations without a recorded role remain in SQLite and are excluded from history.

Create a real account. There are no built-in passwords. Set the `ACCOUNT_PASSWORD` environment variable to a password of 15–256 characters, then run:

```powershell
node scripts/create-account.mjs you@example.org 'Workspace Administrator' project_manager
```

Use your own email/name and clear the temporary password environment variable afterwards. The script stores a salted password hash, not the password. Then:

```powershell
npm start
```

Frontend: localhost:8080; Express: 3001; Python: 8000. Open `/login`, choose the account's role and enter its actual credentials. Old demo passwords/sessions no longer work.

For only local record management, run `npm --prefix backend start` and `npm run start:frontend` in separate terminals. Python/model availability affects AI actions, not record management.

## Accounts and data

Supported roles: `project_manager`, `business_analyst`, `developer`, `qa_engineer`, `designer`, `client`. Project Managers administer all workspace projects. Other accounts require membership after account creation:

```powershell
node scripts/grant-project-access.mjs colleague@example.org PROJECT_UUID
```

Team directory records do not create logins or grant access. Sessions expire after eight hours and are revoked on sign-out. Use **Account and security** (`/account`) for invitations, password recovery, roles, disabling accounts, membership and session revocation. Authenticator MFA and single-use backup codes are supported. Local accounts are the chosen identity provider; SSO is not implemented. See the identity runbook before provisioning users.

Startup initializes tables without inserting demo projects/artifacts. Module screens read and write SQLite, show empty/error states and missing measurements, and cap lists at 500 records with a notice. Assistant history is private to the signed-in account and role. When live AI is enabled, the provider receives the question, recent questions and selected saved records.

Existing database rows, including old sample records, are preserved. Back up and review them before cleanup. Legacy seed scripts are demonstration utilities and must not run against organisational databases. Business data lives in SQLite; labels, permissions and algorithms remain code, while secrets/endpoints remain environment settings.

## Verification

```powershell
npm test
npm run typecheck
npm run build
node tests/production-smoke.mjs
python tests/test_backup.py
npm run lint
```

Tests use an isolated temporary database. Legacy mock-token feature scripts are not the acceptance suite. To check the browser against disposable fixtures, run `node tests/ui-smoke-server.mjs` (port 18080). Its deliberately public test account is only for that disposable workspace; stop the server afterwards.

### Live Assistant verification

Run `node tests/assistant-live-smoke.mjs` to test the configured Groq model. This opt-in command uses provider quota and requires `GROQ_API_KEY` with local-only mode disabled. It creates a temporary SQLite database, sends synthetic project records and questions through the authenticated Assistant endpoint, and removes the database on completion. No existing workspace records are used. To rerun specific checks, append names such as `two-hop`, `links`, `before-edit after-edit` or `client`.

After building with Node 24, run `node tests/production-smoke.mjs --live-assistant` to check two live chat turns through the built frontend server functions. Omitting the flag keeps that test offline. See the [module verification record](docs/MODULE_VERIFICATION.md) for the last observed results.

The test compares newly generated values with the answer body and cited evidence. It checks linked records, updates, missing facts, unlinked risks and role boundaries. Local fallback responses fail the live test. A run covers the tested questions only. Graph results are bounded excerpts and the model can make mistakes. Review the listed records before acting on a consequential answer.

Typecheck, production build, integration tests, the production HTTP smoke test and the SQLite backup test passed. Both npm dependency audits and the pinned Python dependency scan report zero known advisories. Legacy lint debt remains. Public GitHub live sync passed; private provider accounts, the actual HTTPS proxy and load acceptance still require verification.

## Deployment

Compose shares a SQLite volume between both Node services, runs the built Nitro server as a non-root user, and publishes only the frontend on loopback. An HTTPS reverse proxy and production environment configuration are required. Local Docker health, non-root execution, shared volume and restart persistence checks passed on 1 December 2026. Repeat acceptance on the organisation's target host. Follow [operations and acceptance requirements](docs/OPERATIONS.md).

Keep the DB/WAL on local persistent storage on one host; avoid a database shared over NFS/SMB between machines. Benchmark expected write contention. See [SQLite deployment guidance](https://www.sqlite.org/whentouse.html) and the [readiness review](docs/ORGANISATION_READINESS.md).

Jira now includes an explicit, project-scoped SQLite demo with load/remove controls, separate from live imports. Missing Team capacity/workload measurements no longer default to invented values. [Remaining acceptance requirements](docs/HANDOVER_REMAINING.md).

## License

[MIT License](LICENSE) &copy; 2026 MADHAVAN200
