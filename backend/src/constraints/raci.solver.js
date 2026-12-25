/**
 * constraints/raci.solver.js
 *
 * Deterministic, LLM-free constraint solver for RACI matrices and team governance.
 *
 * Formal invariants enforced:
 *   - The "One Accountable" Invariant: every RACI activity must have exactly 1 "A"
 *   - Responsible must exist: every activity must have at least 1 "R"
 *   - Role suitability: Accountable must be a senior/decision-maker role
 *   - Workload Distribution: no individual exceeds capacity_pct threshold
 *   - Task Saturation: individuals with >5 simultaneous "R" assignments are flagged
 *   - RACI completeness: activities missing I (Informed) are flagged for large teams
 *   - Contact info completeness: team members must have valid email
 *   - Ghost member detection: members with zero tasks, zero reviews, and 0% capacity
 */

/* ── Role Seniority Classification ───────────────────────────────────────── */

const JUNIOR_ROLES = new Set([
  "intern", "junior", "junior developer", "junior engineer",
  "associate", "associate developer", "trainee", "apprentice",
]);

const SENIOR_ROLES = new Set([
  "senior", "lead", "principal", "architect", "director", "vp", "cto",
  "head", "manager", "team lead", "tech lead", "engineering manager",
  "staff engineer", "distinguished engineer", "fellow",
  "senior developer", "senior engineer", "senior architect",
]);

const EXECUTIVE_ROLES = new Set([
  "ceo", "cto", "cpo", "coo", "vp of engineering", "director",
  "vp", "svp", "evp", "president",
]);

function classifyRole(role = "") {
  const lower = role.toLowerCase().trim();
  if (EXECUTIVE_ROLES.has(lower) || [...EXECUTIVE_ROLES].some(r => lower.includes(r))) return "executive";
  if (SENIOR_ROLES.has(lower)   || [...SENIOR_ROLES].some(r => lower.includes(r)))   return "senior";
  if (JUNIOR_ROLES.has(lower)   || [...JUNIOR_ROLES].some(r => lower.includes(r)))   return "junior";
  return "mid";
}

/* ── Email Validation ─────────────────────────────────────────────────────── */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ── Main Solver ──────────────────────────────────────────────────────────── */

/**
 * Runs all RACI and team governance constraint checks deterministically.
 *
 * @param {{ members: Array, raci: Array }} workspace
 * @returns {RaciAnalysis}
 */
export function solveRaci(workspace) {
  const { members = [], raci = [] } = workspace;
  const violations  = [];
  const warnings    = [];
  const suggestions = [];

  /* ── 1. RACI Activity — "One Accountable" Invariant ─────────────────────── */
  for (const activity of raci) {
    const accountable = (activity.accountable || "")
      .split(",").map(s => s.trim()).filter(Boolean);
    const responsible = (activity.responsible || "")
      .split(",").map(s => s.trim()).filter(Boolean);

    // Rule: exactly 1 Accountable
    if (accountable.length === 0) {
      violations.push({
        rule: "RACI-001",
        severity: "CRITICAL",
        activity: activity.activity,
        message: `RACI activity "${activity.activity}" has NO Accountable (A) assigned. Every task must have exactly one person who owns the outcome and holds final sign-off authority.`,
        fix: `Assign exactly one decision-maker (typically a Tech Lead or Project Manager) as Accountable for "${activity.activity}".`,
      });
    } else if (accountable.length > 1) {
      violations.push({
        rule: "RACI-002",
        severity: "CRITICAL",
        activity: activity.activity,
        message: `RACI activity "${activity.activity}" has ${accountable.length} Accountable persons (${accountable.join(", ")}). Multiple Accountables create diffusion of responsibility — no one truly owns the outcome.`,
        fix: `Reduce to exactly one Accountable for "${activity.activity}". The others should be reclassified as Responsible (R) or Consulted (C).`,
      });
    }

    // Rule: at least 1 Responsible
    if (responsible.length === 0) {
      violations.push({
        rule: "RACI-003",
        severity: "HIGH",
        activity: activity.activity,
        message: `RACI activity "${activity.activity}" has NO Responsible (R) person assigned. Without an R, no one is doing the actual work.`,
        fix: `Assign at least one team member as Responsible for the execution of "${activity.activity}".`,
      });
    }

    // Rule: Accountable should not also be Responsible for non-trivial activities
    const aInR = accountable.filter(a => responsible.includes(a));
    if (aInR.length > 0 && responsible.length === 1 && accountable.length === 1) {
      // One person is both A and R — flag as a warning for large teams
      if (members.length > 3) {
        warnings.push({
          rule: "RACI-004",
          severity: "MEDIUM",
          activity: activity.activity,
          message: `${aInR[0]} is both Accountable and Responsible for "${activity.activity}". In teams larger than 3, this indicates an under-delegation pattern.`,
          fix: `Delegate the Responsible (execution) role to another team member and keep ${aInR[0]} as Accountable (oversight only).`,
        });
      }
    }

    // Rule: Informed list should exist for activities in large teams
    if (members.length > 5) {
      const informed = (activity.informed || "").split(",").map(s => s.trim()).filter(Boolean);
      if (informed.length === 0) {
        warnings.push({
          rule: "RACI-005",
          severity: "LOW",
          activity: activity.activity,
          message: `RACI activity "${activity.activity}" has no Informed (I) parties. In a team of ${members.length}, stakeholders and adjacent teams should be kept informed of outcomes.`,
          fix: `Add relevant stakeholders/PMs/adjacent team leads to the Informed column for "${activity.activity}".`,
        });
      }
    }
  }

  /* ── 2. Role Suitability for Accountable Assignments ────────────────────── */
  const memberRoleMap = new Map(members.map(m => [m.name, m.role || ""]));

  for (const activity of raci) {
    const accountable = (activity.accountable || "")
      .split(",").map(s => s.trim()).filter(Boolean);

    for (const person of accountable) {
      const role     = memberRoleMap.get(person) || "";
      const seniority = classifyRole(role);

      if (seniority === "junior") {
        violations.push({
          rule: "RACI-006",
          severity: "HIGH",
          activity: activity.activity,
          message: `"${person}" (role: "${role}") is Accountable for "${activity.activity}" but their role is classified as junior-level. Accountable parties must have decision-making authority and organizational accountability.`,
          fix: `Replace "${person}" with a senior engineer, tech lead, or manager as Accountable for "${activity.activity}". Move ${person} to Responsible (R).`,
        });
      }
    }
  }

  /* ── 3. Workload Saturation Detection ────────────────────────────────────── */
  // Count "R" assignments per person across all activities
  const rAssignmentCount = new Map();
  const aAssignmentCount = new Map();

  for (const activity of raci) {
    const responsible = (activity.responsible || "").split(",").map(s => s.trim()).filter(Boolean);
    const accountable = (activity.accountable || "").split(",").map(s => s.trim()).filter(Boolean);

    for (const p of responsible) {
      rAssignmentCount.set(p, (rAssignmentCount.get(p) || 0) + 1);
    }
    for (const p of accountable) {
      aAssignmentCount.set(p, (aAssignmentCount.get(p) || 0) + 1);
    }
  }

  for (const [person, count] of rAssignmentCount.entries()) {
    if (count > 6) {
      violations.push({
        rule: "RACI-007",
        severity: "HIGH",
        activity: "team-workload",
        message: `"${person}" is Responsible (R) for ${count} activities simultaneously. This exceeds the recommended maximum of 6 concurrent responsibilities and is a bottleneck risk.`,
        fix: `Redistribute some of ${person}'s Responsible assignments to other team members or prioritize activities to reduce their concurrent load.`,
      });
    } else if (count > 4) {
      warnings.push({
        rule: "RACI-007W",
        severity: "MEDIUM",
        activity: "team-workload",
        message: `"${person}" is Responsible for ${count} activities (warning threshold: 4). Monitor their workload capacity.`,
        fix: `Review and potentially redistribute one of ${person}'s Responsible assignments.`,
      });
    }
  }

  for (const [person, count] of aAssignmentCount.entries()) {
    if (count > 8) {
      warnings.push({
        rule: "RACI-008",
        severity: "MEDIUM",
        activity: "team-workload",
        message: `"${person}" is Accountable for ${count} activities. Excessive accountability creates decision bottlenecks when this person is unavailable.`,
        fix: `Delegate some accountability to other leads to distribute governance responsibility.`,
      });
    }
  }

  /* ── 4. Team Member Validation ───────────────────────────────────────────── */
  for (const m of members) {
    // Email format validation
    if (!m.email || !EMAIL_RE.test(m.email)) {
      warnings.push({
        rule: "RACI-009",
        severity: "MEDIUM",
        activity: "team-member",
        message: `Team member "${m.name}" has an invalid or missing email address: "${m.email || "(none)"}". Valid email is required for notifications and access provisioning.`,
        fix: `Update the email for "${m.name}" to a valid corporate email address.`,
      });
    }

    // Capacity over 100%
    if ((m.capacity_pct || 0) > 100) {
      violations.push({
        rule: "RACI-010",
        severity: "HIGH",
        activity: "team-member",
        message: `Team member "${m.name}" has capacity_pct=${m.capacity_pct}%, which exceeds 100%. Capacity cannot exceed 100% without burnout risk.`,
        fix: `Reduce ${m.name}'s assignments so their total allocation does not exceed 100%.`,
      });
    }

    // Ghost member detection
    const isGhost = (m.active_tasks || 0) === 0
                 && (m.reviews_done || 0) === 0
                 && (m.capacity_pct || 0) === 0;
    if (isGhost) {
      warnings.push({
        rule: "RACI-011",
        severity: "LOW",
        activity: "team-member",
        message: `Team member "${m.name}" has 0 active tasks, 0 reviews done, and 0% capacity. This may indicate a deactivated or onboarding-pending team member.`,
        fix: `Verify the status of "${m.name}". If inactive, archive them. If onboarding, set their initial capacity appropriately.`,
      });
    }

    // Role missing
    if (!m.role) {
      warnings.push({
        rule: "RACI-012",
        severity: "MEDIUM",
        activity: "team-member",
        message: `Team member "${m.name}" has no role assigned. Unassigned roles prevent correct RACI accountability checks.`,
        fix: `Assign a specific role to "${m.name}" (e.g., "Senior Engineer", "QA Lead", "Product Manager").`,
      });
    }
  }

  /* ── 5. RACI Coverage vs. Team Members ──────────────────────────────────── */
  // Check if any team member is not in ANY RACI activity
  const allRaciPersons = new Set(
    raci.flatMap(a =>
      [a.responsible, a.accountable, a.consulted, a.informed]
        .flatMap(s => (s || "").split(",").map(x => x.trim()).filter(Boolean))
    )
  );

  for (const m of members) {
    if (!allRaciPersons.has(m.name)) {
      suggestions.push({
        rule: "RACI-013",
        message: `Team member "${m.name}" is not assigned to any RACI activity. Every team member should have at least one role in the RACI matrix.`,
        fix: `Assign "${m.name}" as Responsible, Consulted, or Informed on at least one activity, or verify they are correctly listed.`,
      });
    }
  }

  /* ── Metrics ─────────────────────────────────────────────────────────────── */
  const criticalCount = violations.filter(v => v.severity === "CRITICAL").length;
  const highCount     = violations.filter(v => v.severity === "HIGH").length;
  const totalMembers  = members.length;
  const totalActivities = raci.length;
  const avgCapacity   = totalMembers > 0
    ? Math.round(members.reduce((a, m) => a + (m.capacity_pct || 0), 0) / totalMembers)
    : 0;

  const assignedCount = members.filter(m => allRaciPersons.has(m.name)).length;
  const coverageRate  = totalMembers > 0 ? Math.round((assignedCount / totalMembers) * 100) : 100;

  let healthScore = 100 - (criticalCount * 20) - (highCount * 8) - (warnings.length * 3);
  healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

  return {
    ok: violations.length === 0,
    violations,
    warnings,
    suggestions,
    metrics: {
      totalMembers,
      totalActivities,
      avgCapacity,
      coverageRate,
      criticalCount,
      highCount,
      warningCount:   warnings.length,
      healthScore,
    },
    solver: "raci-constraint-engine-v1",
  };
}
