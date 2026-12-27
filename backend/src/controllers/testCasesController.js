import { nextRecordCode } from '../services/record-codes.js';
/**
 * controllers/testCasesController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run, transaction } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

import {
  solveQa,
  bvaNumeric,
  bvaString,
  generatePairwise,
  validateTestCases,
  scoreTestSuite,
} from "../constraints/qa.solver.js";

function parseJson(str, fallback = []) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

async function loadFullQaState(pid) {
  const testCases = await all("SELECT * FROM test_cases WHERE project_id = ? ORDER BY code ASC", [pid]);
  const testRuns = await all("SELECT * FROM test_runs WHERE project_id = ? ORDER BY executed_at DESC LIMIT 10", [pid]);
  const defects = await all("SELECT * FROM test_defects WHERE project_id = ? ORDER BY code ASC", [pid]);

  const parsedCases = testCases.map(t => ({
    ...t,
    automated: Boolean(t.automated),
    steps: parseJson(t.steps, []),
  }));

  return { testCases: parsedCases, testRuns, defects };
}

export const getTestsWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { testCases, testRuns, defects } = await loadFullQaState(pid);

  const total = testCases.length;
  const passed = testCases.filter(t => t.status === "Passed").length;
  const failed = testCases.filter(t => t.status === "Failed").length;
  const blocked = testCases.filter(t => t.status === "Blocked").length;
  const pending = testCases.filter(t => t.status === "Pending" || t.status === "Draft").length;
  const automated = testCases.filter(t => t.automated === 1 || t.automated === true).length;

  // Run deterministic constraint solver & suite scorer
  const solver = solveQa({ testCases, testRuns, defects });
  const suiteCompleteness = solver.suiteScore?.score ?? 0;

  // Calculate actual pass/fail rates from live test cases
  const completedTests = passed + failed;
  const passRate = completedTests > 0 ? Math.round((passed / completedTests) * 100) : 0;
  const failRate = completedTests > 0 ? Math.round((failed / completedTests) * 100) : 0;

  // Calculate quality score deterministically: 100 minus defect penalties
  const openCriticalDefects = defects.filter(d => d.severity === "critical" && d.status === "open").length;
  const openHighDefects = defects.filter(d => d.severity === "high" && d.status === "open").length;
  const qualityScore = Math.max(0, Math.min(100, Math.round(
    suiteCompleteness * 0.5 + (100 - (openCriticalDefects * 25 + openHighDefects * 10)) * 0.5
  )));

  res.json({
    testCases,
    testRuns,
    defects,
    metrics: {
      total,
      passed,
      failed,
      blocked,
      pending,
      passRate,
      failRate,
      coverage: suiteCompleteness,
      automationCoverage: total > 0 ? Math.round((automated / total) * 100) : 0,
      defectsCount: defects.length,
      qualityScore,
    },
    solver,
  });
});

export const validateTests = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { testCases, testRuns, defects } = await loadFullQaState(pid);
  const solver = solveQa({ testCases, testRuns, defects });
  res.json(solver);
});

export const generateBvaTests = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    feature = "Boundary Verification",
    parameters = [],
  } = req.body;

  if (!Array.isArray(parameters) || !parameters.length || parameters.length > 50 || parameters.some(p =>
    typeof p.name !== 'string' || !p.name.trim() || !['number','string'].includes(p.type) ||
    (p.type==='number' ? !Number.isFinite(p.min) || !Number.isFinite(p.max) || p.min>p.max || (p.step!==undefined && (!Number.isFinite(p.step)||p.step<=0)) : !Number.isInteger(p.minLen)||!Number.isInteger(p.maxLen)||p.minLen<0||p.maxLen<p.minLen||p.maxLen>10000)
  )) return res.status(400).json({error:'Provide 1 to 50 named parameters with valid explicit bounds'});
  const now = new Date().toISOString();
  const createdCases = await transaction(async () => {
  const createdCases = [];

  for (const param of parameters) {
    let bvaPoints = [];
    if (param.type === "number") {
      bvaPoints = bvaNumeric(param.min, param.max, param.step || 1);
    } else {
      bvaPoints = bvaString(param.minLen, param.maxLen);
    }

    for (const pt of bvaPoints) {
      const id = randomUUID();
      const code = await nextRecordCode(pid,'TC');
      const isInvalid = pt.class === "invalid";
      const title = `[BVA] Verify ${param.name} with ${pt.label}`;
      const expected = isInvalid
        ? `System rejects input '${String(pt.value)}' with validation error 422.`
        : `System accepts input '${String(pt.value)}' with HTTP 200/201.`;

      const steps = [
        `Prepare payload with ${param.name} = '${String(pt.value)}'`,
        `Submit request to ${feature} endpoint`,
        isInvalid ? `Verify HTTP 422 Unprocessable Entity` : `Verify HTTP 200 OK`,
      ];

      await run(
        `INSERT INTO test_cases
         (id, project_id, code, title, module, category, priority, risk, status, automated, tester, env, steps_count, preconditions, steps, expected_result, last_run, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Boundary', ?, ?, 'Pending', 0, NULL, NULL, ?, 'Generated proposal; review preconditions', ?, ?, ?, ?, ?)`,
        [id, pid, code, title, feature, isInvalid ? "P0" : "P1", isInvalid ? "High" : "Low", steps.length, JSON.stringify(steps), expected, null, now, now]
      );

      const row = await get("SELECT * FROM test_cases WHERE id = ?", [id]);
      createdCases.push({ ...row, steps });
    }
  }

  return createdCases;
  });
  res.json({
    success: true,
    engine: "deterministic-bva-solver",
    generatedCount: createdCases.length,
    testCases: createdCases,
  });
});

export const upsertTestCase = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    id, code, title, module: modName = "General", category = "Functional",
    req_code, story_code, priority = "P1", risk = "Medium", status = "Pending",
    automated = 0, tester = null, env = null, steps_count = null,
    preconditions, steps = [], expected_result, last_run = null,
  } = req.body;

  const targetId = id || randomUUID();
  const now = new Date().toISOString();
  const stepsJson = JSON.stringify(steps);

  let finalCode = code;
  if (!finalCode) {
    finalCode = await nextRecordCode(pid,'TC');
  }

  const existing = await get("SELECT id FROM test_cases WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE test_cases
       SET title = ?, module = ?, category = ?, req_code = ?, story_code = ?,
           priority = ?, risk = ?, status = ?, automated = ?, tester = ?,
           env = ?, steps_count = ?, preconditions = ?, steps = ?, expected_result = ?,
           last_run = ?, updated_at = ?
       WHERE id = ?`,
      [title, modName, category, req_code, story_code, priority, risk, status, automated ? 1 : 0, tester, env, steps_count, preconditions, stepsJson, expected_result, last_run, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO test_cases
       (id, project_id, code, title, module, category, req_code, story_code, priority, risk, status, automated, tester, env, steps_count, preconditions, steps, expected_result, last_run, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, finalCode, title, modName, category, req_code, story_code, priority, risk, status, automated ? 1 : 0, tester, env, steps_count, preconditions, stepsJson, expected_result, last_run, now, now]
    );
  }

  const row = await get("SELECT * FROM test_cases WHERE id = ?", [targetId]);
  res.json({ ...row, automated: Boolean(row.automated), steps: parseJson(row.steps, []) });
});

export const deleteTestCase = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await run("DELETE FROM test_cases WHERE id = ?", [id]);
  res.json({ success: true, id });
});

export const executeTestRun = asyncHandler(async (req, res) => {
  res.status(501).json({ error: 'No test runner is configured. Import actual test results instead.' });
});

export const upsertDefect = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, code, title, severity = "medium", status = "open", test_case_id, assigned_to, steps_to_reproduce } = req.body;
  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  let finalCode = code;
  if (!finalCode) {
    finalCode = await nextRecordCode(pid,'BUG');
  }

  const existing = await get("SELECT id FROM test_defects WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE test_defects
       SET title = ?, severity = ?, status = ?, test_case_id = ?, assigned_to = ?, steps_to_reproduce = ?
       WHERE id = ?`,
      [title, severity, status, test_case_id, assigned_to, steps_to_reproduce, targetId]
    );
  } else {
    await run(
      `INSERT INTO test_defects
       (id, project_id, code, title, severity, status, test_case_id, assigned_to, steps_to_reproduce, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, finalCode, title, severity, status, test_case_id, assigned_to, steps_to_reproduce, now]
    );
  }

  const row = await get("SELECT * FROM test_defects WHERE id = ?", [targetId]);
  res.json(row);
});
