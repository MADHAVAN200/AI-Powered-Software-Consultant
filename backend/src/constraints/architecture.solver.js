/**
 * constraints/architecture.solver.js
 *
 * Deterministic, LLM-free constraint solver for software architecture graphs.
 *
 * Algorithms used:
 *   - Tarjan's SCC (Strongly Connected Components) — cycle detection in O(V+E)
 *   - In-degree / Out-degree centrality — SPOF & orphan identification
 *   - Robert C. Martin's Instability metric I = Ce / (Ca + Ce)
 *   - Transitive dependency chain analysis
 *   - Latency & error budget risk scoring
 */

/* ── Graph Utilities ──────────────────────────────────────────────────────── */

/**
 * Build a directed adjacency list from the service array.
 * @param {Array} services - architecture_services rows
 * @returns {{ adj: Map, inDegree: Map, outDegree: Map }}
 */
function buildGraph(services) {
  const adj = new Map();      // name -> [name, ...]  (outgoing edges)
  const inDegree  = new Map();
  const outDegree = new Map();
  const names = new Set(services.map(s => s.name));

  for (const s of services) {
    adj.set(s.name, []);
    inDegree.set(s.name, 0);
    outDegree.set(s.name, 0);
  }

  for (const s of services) {
    const deps = Array.isArray(s.dependencies) ? s.dependencies : [];
    for (const dep of deps) {
      if (!names.has(dep)) continue; // external dependency — skip
      adj.get(s.name).push(dep);
      outDegree.set(s.name, (outDegree.get(s.name) || 0) + 1);
      inDegree.set(dep, (inDegree.get(dep) || 0) + 1);
    }
  }

  return { adj, inDegree, outDegree };
}

/* ── Tarjan's SCC ─────────────────────────────────────────────────────────── */

/**
 * Finds all Strongly Connected Components.
 * Returns an array of SCCs; each SCC with > 1 node is a cycle.
 * Time complexity: O(V + E)
 */
function tarjanSCC(adj) {
  const index   = new Map();
  const lowlink = new Map();
  const onStack = new Map();
  const stack   = [];
  const sccs    = [];
  let   idx     = 0;

  function strongConnect(v) {
    index.set(v, idx);
    lowlink.set(v, idx);
    idx++;
    stack.push(v);
    onStack.set(v, true);

    for (const w of (adj.get(v) || [])) {
      if (!index.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.get(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), index.get(w)));
      }
    }

    if (lowlink.get(v) === index.get(v)) {
      const scc = [];
      let w;
      do {
        w = stack.pop();
        onStack.set(w, false);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc);
    }
  }

  for (const v of adj.keys()) {
    if (!index.has(v)) strongConnect(v);
  }

  return sccs;
}

/* ── Transitive Dependency Depth (BFS) ───────────────────────────────────── */

function bfsDepth(root, adj) {
  const visited = new Set([root]);
  const queue   = [[root, 0]];
  let   maxDepth = 0;
  while (queue.length) {
    const [node, depth] = queue.shift();
    maxDepth = Math.max(maxDepth, depth);
    for (const neighbor of (adj.get(node) || [])) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([neighbor, depth + 1]);
      }
    }
  }
  return maxDepth;
}

/* ── Main Solver ──────────────────────────────────────────────────────────── */

/**
 * Runs all architectural constraint checks deterministically.
 *
 * @param {{ services: Array, events: Array, adrs: Array }} workspace
 * @returns {ArchitectureAnalysis}
 */
export function solveArchitecture(workspace) {
  const { services = [], events = [], adrs = [] } = workspace;
  const violations  = [];
  const warnings    = [];
  const suggestions = [];
  const metrics     = {};

  /* ── 1. Cycle Detection (Tarjan's SCC) ─────────────────────────────────── */
  const { adj, inDegree, outDegree } = buildGraph(services);
  const sccs   = tarjanSCC(adj);
  const cycles = sccs.filter(scc => scc.length > 1);

  if (cycles.length > 0) {
    for (const cycle of cycles) {
      violations.push({
        rule: "ARCH-001",
        severity: "CRITICAL",
        message: `Synchronous circular dependency detected: [${cycle.join(" → ")} → ${cycle[0]}]. This creates a distributed deadlock in synchronous HTTP/gRPC chains.`,
        services: cycle,
        fix: `Introduce an asynchronous event-driven boundary (Kafka/RabbitMQ) or extract a shared library to break the cycle.`,
      });
    }
  }

  /* ── 2. Single Point of Failure (SPOF) Analysis ────────────────────────── */
  const totalServices = services.length;
  for (const s of services) {
    const sDeps = Array.isArray(s.dependencies) ? s.dependencies : [];
    // A SPOF is a service with high in-degree AND low/zero instances AND no redundancy indicator
    const dependentCount = inDegree.get(s.name) || 0;
    const isSPOF = dependentCount >= Math.max(2, Math.floor(totalServices * 0.3))
                   && (s.instances || 1) <= 1;

    if (isSPOF) {
      violations.push({
        rule: "ARCH-002",
        severity: "HIGH",
        message: `"${s.name}" is a Single Point of Failure: ${dependentCount} services depend on it but it runs only ${s.instances || 1} instance(s) with no redundancy.`,
        services: [s.name],
        fix: `Scale "${s.name}" to ≥ 2 instances with a load balancer, or introduce a circuit breaker (Hystrix/Resilience4j) with a fallback queue.`,
      });
    }
  }

  /* ── 3. Orphan Services (No Ingress + No Egress) ───────────────────────── */
  for (const s of services) {
    const inD  = inDegree.get(s.name) || 0;
    const outD = outDegree.get(s.name) || 0;
    if (inD === 0 && outD === 0 && s.type !== "gateway" && s.type !== "external") {
      warnings.push({
        rule: "ARCH-003",
        severity: "MEDIUM",
        message: `"${s.name}" is an orphan service — it has no inbound or outbound connections. It may be a dead service or missing integration definitions.`,
        services: [s.name],
        fix: `Verify whether "${s.name}" is still active. If not, deprecate it. If active, document its ingress and egress routes.`,
      });
    }
  }

  /* ── 4. High Error Rate Services ────────────────────────────────────────── */
  for (const s of services) {
    const errorRate = parseFloat(s.error_rate || 0);
    if (errorRate > 0.05) {
      violations.push({
        rule: "ARCH-004",
        severity: errorRate > 0.10 ? "CRITICAL" : "HIGH",
        message: `"${s.name}" has an error rate of ${(errorRate * 100).toFixed(1)}%, exceeding the 5% SLA threshold.`,
        services: [s.name],
        fix: `Investigate recent deployment changes to "${s.name}". Implement exponential back-off retry with jitter and dead-letter queues for failed operations.`,
      });
    }
  }

  /* ── 5. High Latency Services (P95 > 500ms = SLA breach) ───────────────── */
  for (const s of services) {
    const latency = parseFloat(s.latency_p95 || 0);
    if (latency > 500) {
      violations.push({
        rule: "ARCH-005",
        severity: "HIGH",
        message: `"${s.name}" P95 latency is ${latency}ms, breaching the 500ms SLA threshold.`,
        services: [s.name],
        fix: `Profile "${s.name}" for N+1 query patterns, missing DB indexes, synchronous blocking calls, or memory pressure. Consider caching hot paths with Redis.`,
      });
    } else if (latency > 250) {
      warnings.push({
        rule: "ARCH-005W",
        severity: "MEDIUM",
        message: `"${s.name}" P95 latency is ${latency}ms (warning threshold 250ms).`,
        services: [s.name],
        fix: `Pre-emptively review "${s.name}" for query optimization opportunities.`,
      });
    }
  }

  /* ── 6. Robert C. Martin Instability Metric ──────────────────────────────── */
  for (const s of services) {
    const Ca = inDegree.get(s.name) || 0;   // Afferent coupling
    const Ce = outDegree.get(s.name) || 0;  // Efferent coupling
    const I  = (Ca + Ce) === 0 ? 0 : Ce / (Ca + Ce);

    if (I > 0.8 && Ce > 3) {
      suggestions.push({
        rule: "ARCH-006",
        message: `"${s.name}" has high instability (I=${I.toFixed(2)}): it depends on ${Ce} services but only ${Ca} services depend on it. Changes in its dependencies will frequently destabilize it.`,
        services: [s.name],
        fix: `Introduce a Facade or Anti-Corruption Layer between "${s.name}" and its high-efferent dependencies to reduce direct coupling.`,
      });
    }
  }

  /* ── 7. Transitive Dependency Depth ─────────────────────────────────────── */
  for (const s of services) {
    const depth = bfsDepth(s.name, adj);
    if (depth > 5) {
      warnings.push({
        rule: "ARCH-007",
        severity: "MEDIUM",
        message: `"${s.name}" has a transitive dependency depth of ${depth} hops. Deep chains amplify latency and make fault isolation harder.`,
        services: [s.name],
        fix: `Restructure "${s.name}"'s dependencies to reduce the call chain to ≤ 4 hops by introducing async messaging or caching intermediate results.`,
      });
    }
  }

  /* ── 8. High CPU Services (> 80% avg) ───────────────────────────────────── */
  for (const s of services) {
    const cpu = parseFloat(s.cpu_pct || 0);
    if (cpu > 80) {
      violations.push({
        rule: "ARCH-008",
        severity: "HIGH",
        message: `"${s.name}" averages ${cpu}% CPU utilization. This is near saturation and will cause timeouts under load spikes.`,
        services: [s.name],
        fix: `Scale "${s.name}" horizontally or investigate CPU-intensive operations for offloading to background workers/queues.`,
      });
    }
  }

  /* ── 9. ADR Completeness Checks ─────────────────────────────────────────── */
  for (const adr of adrs) {
    const missingFields = [];
    if (!adr.context)      missingFields.push("context");
    if (!adr.decision)     missingFields.push("decision");
    if (!adr.consequences) missingFields.push("consequences");
    if (missingFields.length > 0) {
      warnings.push({
        rule: "ARCH-009",
        severity: "LOW",
        message: `ADR-${adr.number} "${adr.title}" is missing required fields: ${missingFields.join(", ")}.`,
        services: [],
        fix: `Complete all ADR fields to maintain decision record integrity for future team onboarding.`,
      });
    }
    if (adr.status === "proposed" && !adr.author) {
      warnings.push({
        rule: "ARCH-010",
        severity: "MEDIUM",
        message: `ADR-${adr.number} "${adr.title}" is in "proposed" state but has no assigned author/decision-maker.`,
        services: [],
        fix: `Assign an architect as the decision owner for ADR-${adr.number} to prevent it from stalling indefinitely.`,
      });
    }
  }

  /* ── 10. Event Consumer Validation ──────────────────────────────────────── */
  const serviceNames = new Set(services.map(s => s.name));
  for (const evt of events) {
    const consumers = Array.isArray(evt.consumers) ? evt.consumers : [];
    for (const c of consumers) {
      if (!serviceNames.has(c)) {
        warnings.push({
          rule: "ARCH-011",
          severity: "MEDIUM",
          message: `Event "${evt.name}" lists "${c}" as a consumer, but this service is not defined in the architecture registry.`,
          services: [c],
          fix: `Either add "${c}" to the architecture registry or remove it from the consumer list for event "${evt.name}".`,
        });
      }
    }
    if (consumers.length === 0 && evt.type !== "dead-letter") {
      warnings.push({
        rule: "ARCH-012",
        severity: "LOW",
        message: `Event/topic "${evt.name}" has zero registered consumers. It may be an abandoned event topic producing unread messages.`,
        services: [],
        fix: `Register at least one consumer for "${evt.name}" or deprecate this event topic to avoid message accumulation.`,
      });
    }
  }

  /* ── Metrics Summary ─────────────────────────────────────────────────────── */
  const cycleFree      = cycles.length === 0;
  const criticalCount  = violations.filter(v => v.severity === "CRITICAL").length;
  const highCount      = violations.filter(v => v.severity === "HIGH").length;
  const avgErrorRate   = services.length > 0
    ? (services.reduce((a, s) => a + parseFloat(s.error_rate || 0), 0) / services.length)
    : 0;
  const avgLatency     = services.length > 0
    ? (services.reduce((a, s) => a + parseFloat(s.latency_p95 || 0), 0) / services.length)
    : 0;

  // Health score: start at 100, deduct per violation
  let healthScore = 100;
  healthScore -= criticalCount * 20;
  healthScore -= highCount * 10;
  healthScore -= warnings.length * 3;
  healthScore  = Math.max(0, Math.min(100, Math.round(healthScore)));

  metrics.serviceCount    = services.length;
  metrics.eventCount      = events.length;
  metrics.adrCount        = adrs.length;
  metrics.cycleCount      = cycles.length;
  metrics.spofCount       = violations.filter(v => v.rule === "ARCH-002").length;
  metrics.orphanCount     = warnings.filter(w => w.rule === "ARCH-003").length;
  metrics.avgErrorRate    = parseFloat((avgErrorRate * 100).toFixed(2));
  metrics.avgLatencyP95Ms = parseFloat(avgLatency.toFixed(1));
  metrics.criticalCount   = criticalCount;
  metrics.highCount       = highCount;
  metrics.warningCount    = warnings.length;
  metrics.healthScore     = healthScore;
  metrics.cycleFree       = cycleFree;

  return {
    ok: violations.length === 0,
    violations,
    warnings,
    suggestions,
    metrics,
    cycles: cycles.filter(scc => scc.length > 1),
    solver: "architecture-constraint-engine-v1",
  };
}
