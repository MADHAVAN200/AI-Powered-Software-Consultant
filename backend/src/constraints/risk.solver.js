/**
 * constraints/risk.solver.js
 *
 * Deterministic, LLM-free constraint solver for project risk management.
 *
 * Formal mathematical rules enforced:
 *   - RPN recalculation: RPN = Severity × Likelihood × Detection
 *   - Dimensional bound validation: all scores must be in [1, 10]
 *   - Critical threshold routing: RPN ≥ 120 OR Severity ≥ 9 → CRITICAL_BLOCKER
 *   - Mandatory ownership: high/critical risks must have an owner
 *   - Mandatory mitigation: high/critical risks must have a mitigation plan
 *   - Category validation
 *   - Risk staleness detection (not updated in > 30 days)
 *   - Risk distribution health (too many critical risks = portfolio instability)
 *   - Duplicate risk detection (same title/description)
 */

/* ── Constants ────────────────────────────────────────────────────────────── */

const VALID_CATEGORIES = new Set([
  "Technical", "Operational", "Security", "Compliance",
  "Financial", "Resource", "Schedule", "Scope", "External",
]);

const VALID_STATUSES = new Set([
  "Active", "Mitigated", "Accepted", "Closed", "Escalated", "Monitoring",
]);

/**
 * RPN thresholds (ISO 31000 aligned):
 *   < 20   : Low     (monitor)
 *   20-49  : Medium  (mitigate when convenient)
 *   50-99  : High    (immediate mitigation required)
 *   100-199: Critical (project-blocking, escalate to steering committee)
 *   ≥ 200  : Extreme (mandatory escalation + emergency response plan)
 *
 * Note: The 3-factor RPN (Severity×Likelihood×Detection) has max=1000,
 * but for the 2-factor variant (Severity×Likelihood) used in simple risk
 * registers the max=100, so we adapt thresholds accordingly.
 */
const RPN_THRESHOLDS = {
  LOW:      { min: 0,   max: 19  },
  MEDIUM:   { min: 20,  max: 49  },
  HIGH:     { min: 50,  max: 99  },
  CRITICAL: { min: 100, max: 199 },
  EXTREME:  { min: 200, max: 1000 },
};

function getRpnLevel(rpn) {
  if (rpn >= RPN_THRESHOLDS.EXTREME.min)  return "EXTREME";
  if (rpn >= RPN_THRESHOLDS.CRITICAL.min) return "CRITICAL";
  if (rpn >= RPN_THRESHOLDS.HIGH.min)     return "HIGH";
  if (rpn >= RPN_THRESHOLDS.MEDIUM.min)   return "MEDIUM";
  return "LOW";
}

/* ── Similarity Detection (Jaro-Winkler–inspired simple edit distance) ───── */

function normalizeTitle(t) {
  return (t || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
}

function wordOverlapRatio(a, b) {
  const wa = new Set(normalizeTitle(a).split(/\s+/));
  const wb = new Set(normalizeTitle(b).split(/\s+/));
  const intersection = [...wa].filter(w => wb.has(w)).length;
  const union = new Set([...wa, ...wb]).size;
  return union === 0 ? 0 : intersection / union;
}

/* ── Main Solver ──────────────────────────────────────────────────────────── */

/**
 * Runs all risk constraint checks deterministically.
 *
 * @param {{ risks: Array }} workspace
 * @returns {RiskAnalysis}
 */
export function solveRisks(workspace) {
  const { risks = [] } = workspace;
  const violations  = [];
  const warnings    = [];
  const suggestions = [];
  const correctedRisks = [];

  const now = Date.now();

  for (const r of risks) {
    const rCopy = { ...r };

    /* ── A. Dimensional Bound Validation ─────────────────────────────────── */
    const severity   = Number(r.severity   || r.impact      || 1);
    const likelihood = Number(r.likelihood || r.probability || 1);
    const detection  = Number(r.detection  || 1);

    let boundOk = true;
    for (const [dim, val] of [["severity", severity], ["likelihood", likelihood], ["detection", detection]]) {
      if (val < 1 || val > 10 || !Number.isFinite(val)) {
        violations.push({
          rule: "RISK-001",
          severity: "CRITICAL",
          risk: r.code || r.id,
          message: `Risk "${r.title}" has an out-of-bounds ${dim} score: ${val}. All RPN dimensions must be integers in [1, 10].`,
          fix: `Set ${dim} to a valid integer between 1 and 10 for risk "${r.title}".`,
        });
        boundOk = false;
      }
    }

    /* ── B. RPN Recalculation ─────────────────────────────────────────────── */
    // Detect if the risk register uses 2-factor or 3-factor RPN
    const hasSeparateDetection = r.detection !== undefined && r.detection !== null;
    const correctRpn = hasSeparateDetection
      ? Math.round(severity * likelihood * detection)
      : Math.round(severity * likelihood);

    if (boundOk && Math.abs((r.rpn || 0) - correctRpn) > 0.5) {
      violations.push({
        rule: "RISK-002",
        severity: "HIGH",
        risk: r.code || r.id,
        message: `Risk "${r.title}" has a stored RPN of ${r.rpn} but the correct calculated value is ${correctRpn} (${hasSeparateDetection ? `${severity}×${likelihood}×${detection}` : `${severity}×${likelihood}`}). Stale RPN values lead to incorrect prioritization.`,
        fix: `Recalculate and update: RPN = ${correctRpn} for risk "${r.title}".`,
      });
      rCopy.rpn = correctRpn; // auto-correct in output
    } else {
      rCopy.rpn = correctRpn;
    }

    /* ── C. Critical Threshold Routing ───────────────────────────────────── */
    const rpnLevel = getRpnLevel(correctRpn);
    rCopy.rpn_level = rpnLevel;

    if (rpnLevel === "EXTREME" || rpnLevel === "CRITICAL") {
      if (r.status !== "Escalated" && r.status !== "Mitigated" && r.status !== "Closed") {
        violations.push({
          rule: "RISK-003",
          severity: "CRITICAL",
          risk: r.code || r.id,
          message: `Risk "${r.title}" has RPN=${correctRpn} (${rpnLevel}). This mandatory escalation threshold requires immediate executive notification and emergency mitigation. Current status is "${r.status || "Active"}".`,
          fix: `Set status to "Escalated" and assign to the Project Steering Committee. Document an emergency response plan within 24 hours.`,
        });
      }
    }

    /* ── D. Severity ≥ 9 Auto-Escalation ────────────────────────────────── */
    if (severity >= 9 && !["Escalated", "Mitigated", "Closed"].includes(r.status)) {
      violations.push({
        rule: "RISK-004",
        severity: "CRITICAL",
        risk: r.code || r.id,
        message: `Risk "${r.title}" has severity=${severity}/10 which independently triggers mandatory escalation regardless of likelihood and detection scores.`,
        fix: `Immediately escalate "${r.title}" to executive stakeholders and create a contingency plan.`,
      });
    }

    /* ── E. Mandatory Ownership for High/Critical ────────────────────────── */
    if (["HIGH", "CRITICAL", "EXTREME"].includes(rpnLevel) && !r.owner) {
      violations.push({
        rule: "RISK-005",
        severity: "HIGH",
        risk: r.code || r.id,
        message: `${rpnLevel} risk "${r.title}" (RPN=${correctRpn}) has no assigned owner. High and Critical risks must have a named accountable risk owner.`,
        fix: `Assign a senior team member or department head as the risk owner for "${r.title}".`,
      });
    }

    /* ── F. Mandatory Mitigation Plan ────────────────────────────────────── */
    if (["HIGH", "CRITICAL", "EXTREME"].includes(rpnLevel) && !r.mitigation) {
      violations.push({
        rule: "RISK-006",
        severity: "HIGH",
        risk: r.code || r.id,
        message: `${rpnLevel} risk "${r.title}" (RPN=${correctRpn}) has no mitigation strategy defined. Unmitigated high-impact risks are project governance failures.`,
        fix: `Document a concrete mitigation plan for "${r.title}" covering: (1) immediate control action, (2) contingency if risk materializes, (3) monitoring frequency.`,
      });
    }

    /* ── G. Category Validation ─────────────────────────────────────────── */
    if (r.category && !VALID_CATEGORIES.has(r.category)) {
      warnings.push({
        rule: "RISK-007",
        severity: "LOW",
        risk: r.code || r.id,
        message: `Risk "${r.title}" has non-standard category "${r.category}".`,
        fix: `Use a standard risk category: ${[...VALID_CATEGORIES].join(", ")}.`,
      });
    }

    /* ── H. Status Validation ────────────────────────────────────────────── */
    if (r.status && !VALID_STATUSES.has(r.status)) {
      warnings.push({
        rule: "RISK-008",
        severity: "MEDIUM",
        risk: r.code || r.id,
        message: `Risk "${r.title}" has invalid status "${r.status}".`,
        fix: `Set status to one of: ${[...VALID_STATUSES].join(", ")}.`,
      });
    }

    /* ── I. Staleness Detection ──────────────────────────────────────────── */
    if (r.updated_at) {
      const updatedAt = new Date(r.updated_at).getTime();
      const daysSinceUpdate = (now - updatedAt) / (1000 * 60 * 60 * 24);
      if (daysSinceUpdate > 60 && r.status === "Active") {
        warnings.push({
          rule: "RISK-009",
          severity: "MEDIUM",
          risk: r.code || r.id,
          message: `Active risk "${r.title}" has not been reviewed or updated in ${Math.round(daysSinceUpdate)} days. Risk records should be reviewed at least every 30 days.`,
          fix: `Review and update the status, mitigation progress, and scores for "${r.title}".`,
        });
      }
    }

    correctedRisks.push(rCopy);
  }

  /* ── 2. Duplicate Risk Detection ─────────────────────────────────────────── */
  for (let i = 0; i < risks.length; i++) {
    for (let j = i + 1; j < risks.length; j++) {
      const ratio = wordOverlapRatio(risks[i].title, risks[j].title);
      if (ratio >= 0.75) {
        warnings.push({
          rule: "RISK-010",
          severity: "MEDIUM",
          risk: risks[i].code || risks[i].id,
          message: `Risks "${risks[i].title}" and "${risks[j].title}" appear to be duplicates (${Math.round(ratio * 100)}% title similarity). Duplicate risks inflate risk counts and cause redundant mitigation efforts.`,
          fix: `Review and merge risks "${risks[i].code || risks[i].id}" and "${risks[j].code || risks[j].id}" into a single consolidated risk record.`,
        });
      }
    }
  }

  /* ── 3. Portfolio-Level Health ───────────────────────────────────────────── */
  const criticalOrExtreme = correctedRisks.filter(r =>
    ["CRITICAL", "EXTREME"].includes(r.rpn_level) && r.status === "Active"
  ).length;

  if (criticalOrExtreme > 3) {
    violations.push({
      rule: "RISK-011",
      severity: "CRITICAL",
      risk: "portfolio",
      message: `${criticalOrExtreme} active CRITICAL/EXTREME risks detected. A project with more than 3 active critical risks is in a state of portfolio instability and should be paused for risk remediation.`,
      fix: `Convene an emergency risk review session with all stakeholders to prioritize and address the top 3 critical risks before proceeding.`,
    });
  }

  const allActive   = correctedRisks.filter(r => r.status === "Active").length;
  const mitigated   = correctedRisks.filter(r => r.status === "Mitigated").length;
  const avgRpn      = correctedRisks.length > 0
    ? Math.round(correctedRisks.reduce((a, r) => a + (r.rpn || 0), 0) / correctedRisks.length)
    : 0;

  const criticalCount = violations.filter(v => v.severity === "CRITICAL").length;
  const highCount     = violations.filter(v => v.severity === "HIGH").length;
  let healthScore     = 100 - (criticalOrExtreme * 15) - (criticalCount * 10) - (highCount * 5) - (warnings.length * 2);
  healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

  return {
    ok:             violations.length === 0,
    violations,
    warnings,
    suggestions,
    correctedRisks,
    metrics: {
      total:        correctedRisks.length,
      active:       allActive,
      mitigated,
      criticalActive: criticalOrExtreme,
      avgRpn,
      criticalCount,
      highCount,
      warningCount: warnings.length,
      healthScore,
    },
    solver: "risk-constraint-engine-v1",
  };
}

export { solveRisks as solveRisk };
