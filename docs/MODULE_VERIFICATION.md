# Module verification record

Each sidebar module opens directly to its main list or chat. Advanced records remain in SQLite. The storage checks below also cover secondary tables that are no longer shown on these pages. Open GitHub from Repository or Jira from Requirements using the button beside search.

The original module checks ran locally on 30 November 2026. The live Assistant checks below used separate temporary databases.

| Module | Evidence | Remaining acceptance |
| --- | --- | --- |
| Architecture | SQLite create/read/update; project boundary; client write denial | Domain review forms and validation breadth |
| Database | Same storage checks; atomic table/column replacement and injected rollback | Live database introspection is not implemented |
| API | SQLite create/read/update and access checks | No live endpoint discovery or synthetic load runner |
| Repository | Storage checks; live public GitHub metadata/PR snapshot and repeat sync | Private credentials, large repos, OAuth/webhooks |
| UI/UX | Storage and access checks | No live Figma/accessibility scanning; visual acceptance pending |
| Tests | Storage checks; generated cases remain pending; no fabricated execution | A real application test runner is not implemented |
| Risks | Storage and access checks; safe record numbering | Domain-specific validation and review |
| Knowledge | Saved articles, retrieval and an edited article verified with live Groq | Review with organisation-specific questions |
| Team | Storage and access checks; membership managed separately from directory | Capacity/business-rule acceptance |
| Requirements | Atomic version edit/rollback; project guards; code reconciliation | Full workflow and stakeholder acceptance |
| Documentation | Built-server create, concurrent edit, restore and delete/cascade checks | Visual/export and review acceptance |
| Quality/dashboard | Production HTTP recomputation preserves missing/null and actual zero scores | Existing historic scores may have legacy provenance |
| Assistant/AI | 20 live API cases and a two-turn check via the built frontend server functions | Approval for organisation data, domain review and load testing |
| Accounts | Local lifecycle, MFA/recovery, replay and revocation tests | Organisational emergency-recovery exercise |
| Jira | Deterministic provider/error/pagination/snapshot tests; separate SQLite demo with idempotent load/remove and access tests | Live acceptance unavailable: user has no test account |

The nine generic stored modules cover 22 tables. Their new matrix test checks create, persisted read, update, client denial, cross-project update denial and list visibility for every table. Additional tests cover selected older controller workflows. It does not exercise every browser interaction or every legacy REST field combination.

Business records come from SQLite. Labels, permission contracts, thresholds used by explicit heuristics and test fixtures remain code. Deployment addresses and secrets remain environment settings. Removing all constants would not improve correctness. AI scores are assessments, not measured compliance or actual test execution.

## Live Assistant verification

The final run of `node tests/assistant-live-smoke.mjs` passed 20 of 20 checks with Groq and `openai/gpt-oss-120b`. The test used synthetic values generated for the run, an authenticated API and an isolated SQLite database. It compared values in the answer body with the cited evidence sent to the model. A local fallback fails the test. Earlier runs exposed a missing link to Team and a false mitigation claim after unlinking a risk. Both cases passed after the fixes.

| Checks | Observed result |
| --- | --- |
| 12 individual lookups | The project outcome, requirement approval, document readers, service runtime, repository branch, screen route, retention policy, API access group, actual test result, mitigation, knowledge article instruction and team department matched saved data. |
| 2 relationship questions | The model traced a requirement to its test, risk and article. It also identified the correct risk owner and department, despite an unrelated risk with the same name. |
| 2 questions around an edit | The same knowledge article returned the new form identifier after it changed. |
| 2 missing facts | The model acknowledged a missing document budget and a removed risk link. It did not use the requirement approval as mitigation. |
| 2 restricted roles | A client could read the document audience without receiving the team department. QA could see the test result without the document audience or private requirement details. |

An additional run of `node tests/production-smoke.mjs --live-assistant` on Node 24 verified the built server functions. The first answer identified the document owner and linked business rule. After an owner change, the follow-up returned the new owner and the history retained both turns. The default production smoke test continues to use local lookup.

Groq throttled some requests. Short waits and retries succeeded. These checks cover the selected questions and role boundaries using synthetic data. They do not establish throughput, production deployment acceptance, browser coverage of every role or accuracy for arbitrary questions.
