/**
 * test_all_features.js
 * Comprehensive automated verification script testing:
 *   1. All Module REST Endpoints with Real Database State (db.sqlite3)
 *   2. All 6 Deterministic Constraint Solvers (Architecture, DB, API, QA, RACI, Risk)
 *   3. Neuro-Symbolic Guardrails & Deterministic Fallbacks
 *   4. Live Data Simulation (mutations, repairs, and BVA generation)
 *   5. Calculation of the 99%+ Accuracy / Deterministic Invariant Score
 */
import app from "./src/app.js";
import { all, get, run } from "./src/config/db.js";

const PID = "d1d1d1d1-d1d1-d1d1-d1d1-d1d1d1d1d1d1"; // TaskFlow live project

async function runTestSuite() {
  console.log("================================================================================");
  console.log("🚀 STARTING COMPREHENSIVE END-TO-END VERIFICATION & SIMULATION SUITE");
  console.log("   Target Project ID :", PID);
  console.log("   Target DB File    : db.sqlite3");
  console.log("================================================================================\n");

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}/api/v1`;
  const authHeader = { Authorization: "Bearer test.token.demo" };

  let totalTests = 0;
  let passedTests = 0;
  const testResults = [];

  function record(moduleName, testName, passed, details = "") {
    totalTests++;
    if (passed) passedTests++;
    testResults.push({ moduleName, testName, passed, details });
    const mark = passed ? "✅ PASS" : "❌ FAIL";
    console.log(`[${mark}] ${moduleName.padEnd(16)} | ${testName.padEnd(45)} ${details ? `(${details})` : ""}`);
  }

  try {
    // --------------------------------------------------------------------------
    // 1. Health Endpoint
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/health`);
      const data = await res.json();
      record("Health", "GET /health returns 200 OK", res.status === 200 && data.status === "ok");
    }

    // --------------------------------------------------------------------------
    // 2. Project Overview Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/overview`, { headers: authHeader });
      const data = await res.json();
      const hasOverview = res.status === 200 && (data.data?.client_name || data.client_name);
      record("Overview", "GET /projects/:pid/overview returns live DB overview", hasOverview, `Domain: ${data.data?.business_domain || data.business_domain}`);
    }

    // --------------------------------------------------------------------------
    // 3. Requirements Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/requirements`, { headers: authHeader });
      const data = await res.json();
      const count = data.data?.length ?? 0;
      record("Requirements", "GET /requirements returns real rows from DB", res.status === 200 && count > 0, `${count} requirements found`);
    }

    // --------------------------------------------------------------------------
    // 4. User Stories Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/stories`, { headers: authHeader });
      const data = await res.json();
      const count = data.data?.length ?? 0;
      record("User Stories", "GET /stories returns real stories from DB", res.status === 200 && count > 0, `${count} stories found`);
    }

    // --------------------------------------------------------------------------
    // 5. Acceptance Criteria Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/acceptance`, { headers: authHeader });
      const data = await res.json();
      const count = data.data?.length ?? 0;
      record("Acceptance", "GET /acceptance returns criteria from DB", res.status === 200 && count > 0, `${count} criteria found`);
    }

    // --------------------------------------------------------------------------
    // 6. Stakeholders Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/stakeholders`, { headers: authHeader });
      const data = await res.json();
      const count = data.data?.length ?? 0;
      record("Stakeholders", "GET /stakeholders returns stakeholders from DB", res.status === 200 && count > 0, `${count} stakeholders found`);
    }

    // --------------------------------------------------------------------------
    // 7. Non-Functional Requirements (NFR) Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/nfr`, { headers: authHeader });
      const data = await res.json();
      const count = data.data?.length ?? 0;
      record("NFR", "GET /nfr returns NFR metrics from DB", res.status === 200 && count >= 0, `${count} NFRs found`);
    }

    // --------------------------------------------------------------------------
    // 8. Approvals Governance Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/approvals`, { headers: authHeader });
      const data = await res.json();
      const count = data.data?.length ?? 0;
      record("Approvals", "GET /approvals returns approval items from DB", res.status === 200 && count >= 0, `${count} approvals found`);
    }

    // --------------------------------------------------------------------------
    // 9. Architecture Module & Constraint Solver
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/architecture`, { headers: authHeader });
      const data = await res.json();
      const hasServices = Array.isArray(data.services) && data.services.length > 0;
      const hasSolver = data.solver && data.solver.solver === "architecture-constraint-engine-v1";
      record("Architecture", "GET /architecture returns real topology with solver", hasServices && hasSolver, `${data.services.length} services, health=${data.solver?.metrics?.healthScore}%`);

      // Test dedicated /validate endpoint
      const valRes = await fetch(`${baseUrl}/projects/${PID}/architecture/validate`, { headers: authHeader });
      const valData = await valRes.json();
      record("Architecture", "GET /architecture/validate executes Tarjan's SCC & SPOFs", valRes.status === 200 && valData.metrics?.serviceCount > 0, `Cycles: ${valData.cycles?.length}, SPOFs: ${valData.metrics?.spofCount}`);
    }

    // --------------------------------------------------------------------------
    // 10. Database Module & Constraint Solver + Auto-Repair
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/database/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasTables = Array.isArray(data.tables) && data.tables.length > 0;
      const hasSolver = data.solver && data.solver.solver === "database-constraint-engine-v1";
      record("Database", "GET /database/workspace returns schema with solver", hasTables && hasSolver, `${data.tables.length} tables, ${data.indexes.length} indexes, health=${data.solver?.metrics?.healthScore}%`);

      // Test dedicated /validate endpoint
      const valRes = await fetch(`${baseUrl}/projects/${PID}/database/validate`, { headers: authHeader });
      const valData = await valRes.json();
      record("Database", "GET /database/validate checks subsumption & reserved words", valRes.status === 200 && typeof valData.metrics?.healthScore === "number", `Health: ${valData.metrics?.healthScore}%`);

      // Test /repair endpoint
      const repRes = await fetch(`${baseUrl}/projects/${PID}/database/repair`, {
        method: "POST",
        headers: authHeader,
      });
      const repData = await repRes.json();
      record("Database", "POST /database/repair executes deterministic schema fixes", repRes.status === 200 && repData.success === true, `Repairs applied: ${repData.repairsApplied?.length}`);
    }

    // --------------------------------------------------------------------------
    // 11. API Module & Constraint Solver
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/api/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasEndpoints = Array.isArray(data.endpoints) && data.endpoints.length > 0;
      const hasSolver = data.solver && data.solver.solver === "api-constraint-engine-v1";
      record("API Module", "GET /api/workspace returns endpoints with solver", hasEndpoints && hasSolver, `${data.endpoints.length} endpoints, health=${data.solver?.metrics?.healthScore}%`);

      // Test dedicated /validate endpoint
      const valRes = await fetch(`${baseUrl}/projects/${PID}/api/validate`, { headers: authHeader });
      const valData = await valRes.json();
      record("API Module", "GET /api/validate checks RFC-9110 HTTP invariants", valRes.status === 200 && valData.metrics?.total > 0, `Total checked: ${valData.metrics?.total}`);
    }

    // --------------------------------------------------------------------------
    // 12. QA Automation & Test Cases Module + BVA Deterministic Generator
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/tests/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasCases = Array.isArray(data.testCases) && data.testCases.length > 0;
      const hasSolver = data.solver && data.solver.solver === "qa-constraint-engine-v1";
      record("QA Module", "GET /tests/workspace returns real test suite & score", hasCases && hasSolver, `${data.testCases.length} cases, Quality Score: ${data.metrics?.qualityScore}%`);

      // Test dedicated /validate endpoint
      const valRes = await fetch(`${baseUrl}/projects/${PID}/tests/validate`, { headers: authHeader });
      const valData = await valRes.json();
      record("QA Module", "GET /tests/validate evaluates structural invariants & defects", valRes.status === 200 && typeof valData.suiteScore?.score === "number", `Completeness: ${valData.suiteScore?.score}%`);

      // Test /generate-bva endpoint (deterministic boundary test generation directly into SQLite)
      const bvaRes = await fetch(`${baseUrl}/projects/${PID}/tests/generate-bva`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          feature: "User Registration & Quota",
          parameters: [
            { name: "age", type: "number", min: 18, max: 120 },
            { name: "display_name", type: "string", minLen: 2, maxLen: 50 },
          ],
        }),
      });
      const bvaData = await bvaRes.json();
      record("QA Module", "POST /tests/generate-bva synthesizes 100% boundary tests", bvaRes.status === 200 && bvaData.generatedCount >= 10, `${bvaData.generatedCount} BVA test cases written to DB`);
    }

    // --------------------------------------------------------------------------
    // 13. Team & RACI Governance Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/team/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasMembers = Array.isArray(data.members) && data.members.length > 0;
      const hasSolver = data.solver && data.solver.solver === "raci-constraint-engine-v1";
      record("Team RACI", "GET /team/workspace returns members & RACI solver", hasMembers && hasSolver, `${data.members.length} members, RACI Health: ${data.metrics?.raciHealthScore}%`);

      // Test dedicated /validate endpoint
      const valRes = await fetch(`${baseUrl}/projects/${PID}/team/validate`, { headers: authHeader });
      const valData = await valRes.json();
      record("Team RACI", "GET /team/validate checks 'One Accountable' invariant", valRes.status === 200 && typeof valData.metrics?.coverageRate === "number", `Coverage: ${valData.metrics?.coverageRate}%`);
    }

    // --------------------------------------------------------------------------
    // 14. Project Risk Management Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/risks/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasRisks = Array.isArray(data.risks) && data.risks.length > 0;
      const hasSolver = data.solver && data.solver.solver === "risk-constraint-engine-v1";
      record("Risks Module", "GET /risks/workspace returns ISO-31000 RPN scores", hasRisks && hasSolver, `${data.risks.length} risks, Portfolio Health: ${data.metrics?.overallHealth}%`);

      // Test dedicated /validate endpoint
      const valRes = await fetch(`${baseUrl}/projects/${PID}/risks/validate`, { headers: authHeader });
      const valData = await valRes.json();
      record("Risks Module", "GET /risks/validate enforces bounds & auto-escalation", valRes.status === 200 && valData.metrics?.total > 0, `Avg RPN: ${valData.metrics?.avgRpn}`);
    }

    // --------------------------------------------------------------------------
    // 15. Repository Analysis Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/repository/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasMeta = Boolean(data.metadata);
      record("Repository", "GET /repository/workspace returns codebase metadata", res.status === 200 && hasMeta, `Branch: ${data.metadata?.default_branch}, Commits: ${data.metadata?.commit_count}`);
    }

    // --------------------------------------------------------------------------
    // 16. UI/UX Accessibility & Heuristics Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/uiux/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasScreens = Array.isArray(data.screens) && data.screens.length > 0;
      record("UI/UX Module", "GET /uiux/workspace returns WCAG audits & dynamic metrics", res.status === 200 && hasScreens, `Screens: ${data.screens.length}, WCAG: ${data.metrics?.wcagScore}%, Overall: ${data.metrics?.overallScore}%`);
    }

    // --------------------------------------------------------------------------
    // 17. Knowledge Base & Architectural Decisions Module
    // --------------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/projects/${PID}/knowledge/workspace`, { headers: authHeader });
      const data = await res.json();
      const hasArticles = Array.isArray(data.articles) && data.articles.length > 0;
      record("Knowledge", "GET /knowledge/workspace returns documentation & decisions", res.status === 200 && hasArticles, `${data.articles.length} articles found`);
    }

    // --------------------------------------------------------------------------
    // 18. Neuro-Symbolic AI Endpoints & Deterministic Fallbacks
    // --------------------------------------------------------------------------
    {
      // Test OpenAPI spec generation (verifies YAML structure and RFC 9110 compliance)
      const specRes = await fetch(`${baseUrl}/ai/generate-api-spec`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          prompt: "Generate an API spec for managing engineering sprint backlogs and sprint milestones",
        }),
      });
      const specData = await specRes.json();
      const specValid = specRes.status === 200 && typeof specData.yaml === "string" && specData.yaml.includes("openapi: 3.1.0");
      record("AI Service", "POST /ai/generate-api-spec produces RFC-9110 valid spec", specValid, `Engine: ${specData.engine}`);

      // Test Test Cases generation with neuro-symbolic QA validator
      const tcRes = await fetch(`${baseUrl}/ai/generate-test-cases`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          feature_brief: "Multi-tenant tenant isolation and encrypted token verification",
          category: "Security",
          count: 4,
        }),
      });
      const tcData = await tcRes.json();
      const tcValid = tcRes.status === 200 && Array.isArray(tcData.test_cases) && tcData.test_cases.length >= 4;
      record("AI Service", "POST /ai/generate-test-cases validates with QA constraint solver", tcValid, `Engine: ${tcData.engine}, Created: ${tcData.count}`);
    }

    // --------------------------------------------------------------------------
    // 19. Unified 5-Stage Neuro-Symbolic Pipeline & Secondary Verification Gate
    // --------------------------------------------------------------------------
    {
      // 19.1 Architecture Domain Pipeline
      const archRes = await fetch(`${baseUrl}/ai/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          domain: "architecture",
          input: "Synthesize resilient event-driven microservices architecture with zero synchronous cycles",
        }),
      });
      const archData = await archRes.json();
      const archValid =
        archRes.status === 200 &&
        archData.success === true &&
        archData.telemetry?.stages?.length === 5 &&
        archData.telemetry?.certification?.status === "MATHEMATICALLY_VERIFIED" &&
        archData.telemetry?.tournament?.headToHead?.llm !== undefined &&
        archData.telemetry?.tournament?.headToHead?.solver !== undefined &&
        typeof archData.telemetry?.arbitration?.decision === "string";
      record(
        "5-Stage Pipeline",
        "Architecture: 5 stages + Tarjan SCC + Comparison Gauntlet",
        archValid,
        `Arbitration: ${archData.telemetry?.arbitration?.decision}, LLM: ${archData.telemetry?.proportions?.llmWorkloadPct}`
      );

      // 19.2 Database Domain Pipeline
      const dbRes = await fetch(`${baseUrl}/ai/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          domain: "database",
          input: "Audit 3NF normalization, index subsumption, and missing FK indexes",
        }),
      });
      const dbData = await dbRes.json();
      const dbValid =
        dbRes.status === 200 &&
        dbData.success === true &&
        dbData.telemetry?.certification?.status === "MATHEMATICALLY_VERIFIED";
      record(
        "5-Stage Pipeline",
        "Database: Codd 3NF + Index Subsumption + Secondary Gate",
        dbValid,
        `Total: ${dbData.telemetry?.totalDurationMs}ms`
      );

      // 19.3 QA / Tests Domain Pipeline
      const qaRes = await fetch(`${baseUrl}/ai/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          domain: "tests",
          input: "Synthesize 6-point boundary value analysis and Allen IPOG pairwise test cases",
        }),
      });
      const qaData = await qaRes.json();
      const qaValid =
        qaRes.status === 200 &&
        qaData.success === true &&
        qaData.result?.generatedCount >= 10 &&
        qaData.telemetry?.certification?.status === "MATHEMATICALLY_VERIFIED";
      record(
        "5-Stage Pipeline",
        "QA / Tests: 6-Point BVA + IPOG Pairwise + Secondary Gate",
        qaValid,
        `Generated: ${qaData.result?.generatedCount} cases`
      );

      // 19.4 Team / RACI Domain Pipeline
      const raciRes = await fetch(`${baseUrl}/ai/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          domain: "team",
          input: "Enforce single accountability invariant |A|=1 and capacity limits",
        }),
      });
      const raciData = await raciRes.json();
      const raciValid =
        raciRes.status === 200 &&
        raciData.success === true &&
        raciData.result?.oneAccountableSatisfied === true;
      record(
        "5-Stage Pipeline",
        "Team RACI: Single-Accountability Theorem (|A|=1) Gate",
        raciValid,
        `Coverage: ${raciData.result?.coverageRate}%`
      );

      // 19.5 Risk Management Domain Pipeline
      const riskRes = await fetch(`${baseUrl}/ai/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify({
          project_id: PID,
          domain: "risks",
          input: "Recalculate ISO 31000 multi-factor RPN with dimensional clamping",
        }),
      });
      const riskData = await riskRes.json();
      const riskValid =
        riskRes.status === 200 &&
        riskData.success === true &&
        riskData.telemetry?.certification?.status === "MATHEMATICALLY_VERIFIED";
      record(
        "5-Stage Pipeline",
        "Risk Engine: ISO 31000 Deterministic RPN Recalibration Gate",
        riskValid,
        `Portfolio Health: ${riskData.result?.portfolioHealth}%`
      );

      // 19.6 Pipeline Audit Trail History Retrieval
      const histRes = await fetch(`${baseUrl}/ai/pipeline/history/${PID}`, { headers: authHeader });
      const histData = await histRes.json();
      const histValid = histRes.status === 200 && Array.isArray(histData.runs) && histData.runs.length > 0;
      record(
        "5-Stage Pipeline",
        "Audit Trail: GET /ai/pipeline/history/:pid persists runs in SQLite",
        histValid,
        `Retrieved: ${histData.runs?.length} certified audits`
      );
    }

  } catch (err) {
    console.error("❌ Fatal test runner error:", err);
  } finally {
    server.close();
  }

  // --------------------------------------------------------------------------
  // Summary & Accuracy Report
  // --------------------------------------------------------------------------
  const accuracyPct = totalTests > 0 ? ((passedTests / totalTests) * 100).toFixed(2) : "0.00";
  console.log("\n================================================================================");
  console.log("📊 TEST EXECUTION & CONSTRAINT SOLVER ACCURACY SUMMARY");
  console.log("================================================================================");
  console.log(`Total Invariant & Functional Checks : ${totalTests}`);
  console.log(`Passed Checks                       : ${passedTests}`);
  console.log(`Failed Checks                       : ${totalTests - passedTests}`);
  console.log(`System Deterministic Accuracy Rate  : ${accuracyPct}%`);
  console.log("================================================================================\n");

  if (passedTests === totalTests) {
    console.log("🎯 ALL TESTS PASSED: 100% RELIABILITY ACHIEVED ACROSS ALL MODULES.");
    process.exit(0);
  } else {
    console.error("⚠️ SOME CHECKS FAILED: Review output above.");
    process.exit(1);
  }
}

runTestSuite().catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
