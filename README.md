# Aristotle | AI-Powered Software Consultant

Explore how a software team moves from a business requirement to design, implementation and testing. Aristotle brings project documentation, architecture, API design, quality reviews and an AI assistant into one local workspace.

**This branch is a local demo.** The six sign-ins below are public examples. The browser checks the credentials and selects a role. Anyone with the source can see them. Use sample data only and keep the server on your own machine.

[Setup](#run-locally) · [Demo logins](#demo-logins) · [Walkthrough](#try-a-project-review) · [Architecture](#architecture-and-storage) · [Troubleshooting](#troubleshooting)

## Run locally

Install Git, Node.js 24 and npm. In a terminal, run the following commands.

```sh
git clone https://github.com/MADHAVAN200/AI-Powered-Software-Consultant.git
cd AI-Powered-Software-Consultant
npm ci
npm run dev -- --host 127.0.0.1 --port 8080 --strictPort
```

Open [the role picker](http://127.0.0.1:8080/login) on the same computer. Keep the terminal open while using the app. Press Ctrl+C to stop it. GitHub hosts the source code. The login links here open your local copy.

## Demo logins

Choose a role, check the prefilled login ID and password, then click **Continue to workspace**. Start with Project Manager to see the widest selection of modules.

| Role | Login ID | Password | Suggested first stop |
| --- | --- | --- | --- |
| [Project Manager](http://127.0.0.1:8080/login/project_manager) | `pm@aristotle.dev` | `manager123` | Dashboard and team |
| [Business Analyst](http://127.0.0.1:8080/login/business_analyst) | `ba@aristotle.dev` | `analyst123` | Requirements and documentation |
| [Developer / Architect](http://127.0.0.1:8080/login/developer) | `dev@aristotle.dev` | `developer123` | Architecture, repository, database and API |
| [QA Engineer](http://127.0.0.1:8080/login/qa_engineer) | `qa@aristotle.dev` | `quality123` | Test cases and risk analysis |
| [UI / UX Designer](http://127.0.0.1:8080/login/designer) | `design@aristotle.dev` | `designer123` | UI / UX and design documentation |
| [Client / Stakeholder](http://127.0.0.1:8080/login/client) | `client@aristotle.dev` | `client123` | Project overview and documentation |

Sign out before switching roles. These examples apply only to this public demo. They do not grant access to a private workspace or to a GitHub account.

## Try a project review

Use a sample project and follow one feature, such as an order cancellation, across the workspace.

1. **Dashboard and Team** — select the project, review its scope and identify who owns the feature.
2. **Requirements and Documentation** — describe when an order can be cancelled and what the customer should see.
3. **Architecture, Repository, Database and API** — compare the service design with the stored order status and the cancellation endpoint.
4. **UI / UX** — review the confirmation screen and the message for an order that has already shipped.
5. **Test Cases and Risk Analysis** — cover a successful cancellation, a repeated request and a shipment that begins during cancellation.
6. **Knowledge Base and Assistant** — look for related decisions. If AI is configured, ask which edge cases still need tests and check the answer against the project records.

The available screens depend on the selected role. Treat sample metrics and generated reviews as illustrations. Verify any findings independently before acting on them.

## Optional AI assistance

You can sign in without an API key. For model-backed features, set `GROQ_API_KEY` in the server process environment before starting Vite. Restart the server after changing it. Keep the key out of browser code, screenshots and Git commits.

The [server helper](src/lib/groq.server.ts) sends prompts to Groq. Requests can include project information and use provider quota. Use synthetic examples and review generated text before relying on it.

## Architecture and storage

| Component | Implementation |
| --- | --- |
| Interface | React, TypeScript and Tailwind CSS |
| Routing and server functions | TanStack Router and TanStack Start with Vite |
| Roles and session | [Role definitions](src/lib/roles.ts) and browser local storage under `aristotle.session` |
| Project records | [SQLite data layer](src/lib/db.ts) using `db.sqlite3` in the working directory |
| Sample content | [Demo project setup](src/lib/demo.functions.ts) and [example records](src/lib/demo-content.ts) |
| Pages | [Landing page and login](src/routes) and [workspace modules](src/routes/_authenticated/modules) |

Signing out clears the session. The database persists separately. Stop the server before copying the database for a backup. To start with fresh demo data, move the database and any companion journal files to a backup folder while the app is stopped, then restart and sign in.

## Development

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile |
| `npm run dev -- --host 127.0.0.1` | Start local development |
| `npm run lint` | Run ESLint |
| `npm run build` | Compile the application |

Before submitting a change, test sign-in, project selection, navigation and sign-out with the affected roles. Include reproduction steps and screenshots with synthetic data in [issue reports](https://github.com/MADHAVAN200/AI-Powered-Software-Consultant/issues).

## Troubleshooting

- **Login link does not open** — confirm that the terminal shows port 8080. If busy, choose another port and open `/login` on that port.
- **A module is missing** — sign out and select the appropriate role. Check the route list in the role definitions.
- **SQLite fails to load** — check the Node version and run `npm ci` in the cloned folder. The native SQLite package needs a compatible binary or local build tools.
- **AI requests fail** — check the server environment, provider quota and network access. Keep API keys out of error reports.

## Deployment limits

This demo uses client-side role checks and simulated sessions. Keep it off public networks. A shared deployment requires server-side authentication, authorization on every data operation, private accounts, secure session management and a review of data handling and dependencies.

## License

[MIT License](LICENSE) © 2026 MADHAVAN200
