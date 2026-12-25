/**
 * constraints/api.solver.js
 *
 * Deterministic, LLM-free constraint solver for API endpoints and OpenAPI specs.
 *
 * Rules implemented (aligned with RFC 7230, RFC 9110, OpenAPI 3.1):
 *   - Path parameter consistency (every {param} must be declared)
 *   - HTTP method semantic correctness (safe methods, idempotency)
 *   - Missing security declarations on non-public endpoints
 *   - Latency & error rate SLA thresholds
 *   - URL naming convention violations (camelCase in URLs, reserved words)
 *   - Duplicate endpoint detection
 *   - Version consistency
 *   - OpenAPI YAML structure validation
 */

/* ── HTTP Method Semantics ────────────────────────────────────────────────── */

const SAFE_METHODS     = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);
const IDEMPOTENT       = new Set(["GET", "HEAD", "PUT", "DELETE", "OPTIONS", "TRACE"]);
const BODY_FORBIDDEN   = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);
const MUST_RETURN_BODY = new Set(["POST", "PUT", "PATCH"]);

/* ── URL Naming Anti-Patterns ─────────────────────────────────────────────── */
const URL_CONVENTIONS = [
  {
    rule: "API-URL-001",
    re: /[A-Z]/,  // camelCase or PascalCase in path segments
    message: "URL path segments should be kebab-case (lowercase-with-hyphens), not camelCase or PascalCase.",
    severity: "MEDIUM",
    fix: "Convert URL segments to lowercase and hyphen-separated (e.g., /userProfile → /user-profile).",
  },
  {
    rule: "API-URL-002",
    re: /\/v\d+\/v\d+/i, // double versioning
    message: "URL contains double version prefixes (e.g., /v1/v2/). This indicates a versioning conflict.",
    severity: "HIGH",
    fix: "Standardize on a single version prefix at the root level (e.g., /api/v1/...).",
  },
  {
    rule: "API-URL-003",
    re: /\.(json|xml|html)(?:\?|$)/i, // file extension in URL
    message: "URL path ends with a file extension (.json, .xml, .html). REST APIs should use Accept headers for content negotiation instead.",
    severity: "LOW",
    fix: "Remove the file extension and use Content-Type/Accept headers instead.",
  },
  {
    rule: "API-URL-004",
    re: /\/api\/api\//i, // double /api prefix
    message: "URL contains '/api/api/' which is a redundant double prefix.",
    severity: "MEDIUM",
    fix: "Remove one /api prefix from the URL.",
  },
];

/* ── Extract path parameters from a URL template ─────────────────────────── */
function extractPathParams(path) {
  const matches = path.match(/\{([^}]+)\}/g) || [];
  return matches.map(m => m.slice(1, -1));
}

/* ── Main Solver ──────────────────────────────────────────────────────────── */

/**
 * Runs all API constraint checks deterministically.
 *
 * @param {{ endpoints: Array, specs: Array }} workspace
 * @returns {ApiAnalysis}
 */
export function solveApi(workspace) {
  const { endpoints = [], specs = [] } = workspace;
  const violations  = [];
  const warnings    = [];
  const suggestions = [];

  /* ── 1. Duplicate Endpoint Detection ────────────────────────────────────── */
  const endpointSigs = new Map();
  for (const e of endpoints) {
    const sig = `${(e.method || "").toUpperCase()}:${(e.path || "").trim()}`;
    if (endpointSigs.has(sig)) {
      violations.push({
        rule: "API-001",
        severity: "CRITICAL",
        endpoint: sig,
        message: `Duplicate endpoint detected: "${sig}" is defined more than once. This causes unpredictable routing in API gateways and OpenAPI spec conflicts.`,
        fix: `Remove or merge the duplicate "${sig}" endpoint definition. Only one route handler may own a METHOD:PATH combination.`,
      });
    } else {
      endpointSigs.set(sig, e.id);
    }
  }

  /* ── 2. HTTP Method Semantic Compliance ─────────────────────────────────── */
  for (const e of endpoints) {
    const method = (e.method || "").toUpperCase();
    const path   = e.path || "";

    // GET/HEAD/DELETE with a request body schema
    if (BODY_FORBIDDEN.has(method) && e.request_schema && Object.keys(e.request_schema).length > 0) {
      violations.push({
        rule: "API-002",
        severity: "HIGH",
        endpoint: `${method}:${path}`,
        message: `${method} ${path} declares a request body schema. RFC 9110 §9.3 prohibits request bodies on ${method} requests. Many HTTP clients and proxies strip or reject them.`,
        fix: `Move these parameters to query string parameters (e.g., ?filter=value) or use a POST endpoint for this operation.`,
      });
    }

    // POST without a response schema
    if (method === "POST" && (!e.response_schema || Object.keys(e.response_schema || {}).length === 0)) {
      warnings.push({
        rule: "API-003",
        severity: "MEDIUM",
        endpoint: `${method}:${path}`,
        message: `POST ${path} has no response schema defined. RFC 7231 requires POST endpoints to document the created resource representation or at minimum a status response.`,
        fix: `Add a response_schema defining the created resource or a {"status": "ok", "id": "uuid"} confirmation structure.`,
      });
    }

    // Validate method string
    const VALID_METHODS = new Set(["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS","TRACE"]);
    if (!VALID_METHODS.has(method)) {
      violations.push({
        rule: "API-004",
        severity: "CRITICAL",
        endpoint: `${method}:${path}`,
        message: `"${method}" is not a valid HTTP method. Valid methods are: ${[...VALID_METHODS].join(", ")}.`,
        fix: `Correct the HTTP method for endpoint at path "${path}".`,
      });
    }
  }

  /* ── 3. Path Parameter Consistency ──────────────────────────────────────── */
  for (const e of endpoints) {
    const pathParams    = extractPathParams(e.path || "");
    const reqSchema     = e.request_schema || {};
    const schemaParams  = Object.keys(reqSchema.properties || reqSchema || {});

    for (const param of pathParams) {
      // Path params must not be optional
      if (schemaParams.length > 0 && !schemaParams.includes(param)) {
        warnings.push({
          rule: "API-005",
          severity: "MEDIUM",
          endpoint: `${(e.method || "").toUpperCase()}:${e.path}`,
          message: `Path parameter "{${param}}" is declared in the URL template but not found in the request schema properties. This causes 404/500 errors when clients omit it.`,
          fix: `Add "${param}" to the request_schema properties with "in: path, required: true".`,
        });
      }
    }

    // Path must not contain hardcoded IDs (testing anti-pattern)
    if (/\/[0-9a-f]{8}-[0-9a-f]{4}/i.test(e.path || "")) {
      warnings.push({
        rule: "API-006",
        severity: "HIGH",
        endpoint: `${(e.method || "").toUpperCase()}:${e.path}`,
        message: `URL path appears to contain a hardcoded UUID. API paths should use parameter templates ({id}) not literal IDs.`,
        fix: `Replace the hardcoded UUID with a path parameter template: "${(e.path || "").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "{id}")}"`,
      });
    }
  }

  /* ── 4. Security & Auth Completeness ────────────────────────────────────── */
  for (const e of endpoints) {
    const method = (e.method || "").toUpperCase();
    const path   = e.path || "";

    // Mutation endpoints must require auth
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && !e.auth_required) {
      violations.push({
        rule: "API-007",
        severity: "CRITICAL",
        endpoint: `${method}:${path}`,
        message: `${method} ${path} is a mutation endpoint with auth_required=false. Unauthenticated writes are a critical security vulnerability (OWASP API1:2023 — Broken Object Level Authorization).`,
        fix: `Set auth_required=true and enforce JWT/OAuth2 Bearer token validation in the gateway middleware.`,
      });
    }

    // Admin-like paths should require auth even if read-only
    if (/\/admin\//i.test(path) && !e.auth_required) {
      violations.push({
        rule: "API-008",
        severity: "CRITICAL",
        endpoint: `${method}:${path}`,
        message: `Admin endpoint "${path}" does not require authentication. Administrative endpoints must always enforce authentication and role-based authorization.`,
        fix: `Enable auth_required and add role checking (e.g., require 'admin' role) in the auth middleware.`,
      });
    }
  }

  /* ── 5. Latency & Error Rate SLA ─────────────────────────────────────────── */
  for (const e of endpoints) {
    const latency   = parseFloat(e.latency_ms || 0);
    const errorRate = parseFloat(e.error_rate || 0);
    const sig       = `${(e.method || "").toUpperCase()}:${e.path || ""}`;

    if (latency > 3000) {
      violations.push({
        rule: "API-009",
        severity: "CRITICAL",
        endpoint: sig,
        message: `${sig} has a latency of ${latency}ms, far exceeding the 3-second hard timeout threshold.`,
        fix: `Investigate upstream DB queries, synchronous microservice calls, or file I/O blocking the response. Implement async processing with a polling or webhook callback pattern.`,
      });
    } else if (latency > 1000) {
      warnings.push({
        rule: "API-009W",
        severity: "HIGH",
        endpoint: sig,
        message: `${sig} latency is ${latency}ms (warning threshold: 1000ms).`,
        fix: `Profile for slow DB queries or synchronous cross-service calls.`,
      });
    }

    if (errorRate > 0.05) {
      violations.push({
        rule: "API-010",
        severity: errorRate > 0.10 ? "CRITICAL" : "HIGH",
        endpoint: sig,
        message: `${sig} has a ${(errorRate * 100).toFixed(1)}% error rate, breaching the 5% SLA.`,
        fix: `Review recent deployment logs, exception traces, and upstream service health for "${sig}".`,
      });
    }
  }

  /* ── 6. URL Naming Convention Checks ────────────────────────────────────── */
  for (const e of endpoints) {
    const path = e.path || "";
    const sig  = `${(e.method || "").toUpperCase()}:${path}`;

    for (const conv of URL_CONVENTIONS) {
      // Only test path segments, not parameter placeholders
      const pathSegments = path.replace(/\{[^}]+\}/g, "").replace(/[^/a-zA-Z0-9._-]/g, "");
      if (conv.re.test(pathSegments)) {
        warnings.push({
          rule: conv.rule,
          severity: conv.severity,
          endpoint: sig,
          message: `${sig}: ${conv.message}`,
          fix: conv.fix,
        });
      }
    }
  }

  /* ── 7. Deprecated Endpoint Monitoring ──────────────────────────────────── */
  const deprecatedCount = endpoints.filter(e => e.status === "deprecated").length;
  if (deprecatedCount > 0) {
    suggestions.push({
      rule: "API-011",
      message: `${deprecatedCount} endpoint(s) are in "deprecated" status. Establish a sunset date and Sunset HTTP header (RFC 8594) to notify clients.`,
      fix: `Add "Sunset: <date>" response header to deprecated endpoints and document migration paths in the API changelog.`,
    });
  }

  /* ── 8. Security Score Distribution ─────────────────────────────────────── */
  const lowSecurityEndpoints = endpoints.filter(e => (e.security_score || 100) < 70);
  for (const e of lowSecurityEndpoints) {
    warnings.push({
      rule: "API-012",
      severity: "HIGH",
      endpoint: `${(e.method || "").toUpperCase()}:${e.path || ""}`,
      message: `Endpoint security score is ${e.security_score}/100. Score below 70 indicates missing authentication, insufficient input validation, or unprotected sensitive data exposure.`,
      fix: `Conduct a security review: enforce auth, add input schema validation, rate limit this endpoint, and ensure responses don't leak PII/stack traces.`,
    });
  }

  /* ── Metrics ─────────────────────────────────────────────────────────────── */
  const criticalCount = violations.filter(v => v.severity === "CRITICAL").length;
  const highCount     = violations.filter(v => v.severity === "HIGH").length;
  const total         = endpoints.length;
  const activeCount   = endpoints.filter(e => e.status === "active").length;
  const avgLatency    = total > 0
    ? Math.round(endpoints.reduce((a, e) => a + parseFloat(e.latency_ms || 0), 0) / total)
    : 0;
  const avgSecurity   = total > 0
    ? Math.round(endpoints.reduce((a, e) => a + parseFloat(e.security_score || 100), 0) / total)
    : 100;

  let healthScore = 100 - (criticalCount * 20) - (highCount * 8) - (warnings.length * 3);
  healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

  return {
    ok: violations.length === 0,
    violations,
    warnings,
    suggestions,
    metrics: {
      total,
      active:       activeCount,
      deprecated:   deprecatedCount,
      avgLatency,
      avgSecurity,
      criticalCount,
      highCount,
      warningCount: warnings.length,
      healthScore,
    },
    solver: "api-constraint-engine-v1",
  };
}

/* ── OpenAPI YAML Structure Validator ────────────────────────────────────── */

/**
 * Validates that an OpenAPI 3.1 YAML string (or its parsed JS object)
 * satisfies the minimum required structural requirements.
 * Returns a list of structural violations.
 */
export function validateOpenApiStructure(content) {
  const errs = [];

  if (!content) {
    errs.push({ rule: "OAS-000", message: "OpenAPI spec is empty." });
    return errs;
  }

  const text = typeof content === "string" ? content : JSON.stringify(content);

  if (!text.includes("openapi:") && !text.includes('"openapi"')) {
    errs.push({ rule: "OAS-001", message: 'Missing required "openapi" version field (must be "3.1.0" or "3.0.x").' });
  }
  if (!text.includes("info:") && !text.includes('"info"')) {
    errs.push({ rule: "OAS-002", message: 'Missing required "info" object (title, version required).' });
  }
  if (!text.includes("paths:") && !text.includes('"paths"')) {
    errs.push({ rule: "OAS-003", message: 'Missing required "paths" object. The spec has no endpoints defined.' });
  }
  if (!text.includes("components:") && !text.includes('"components"')) {
    errs.push({ rule: "OAS-004", message: 'Missing "components" section. Schemas should be defined in components/schemas for reusability.' });
  }
  if (text.includes("$ref:") && !text.includes("components:")) {
    errs.push({ rule: "OAS-005", message: '$ref references found but no "components" section to resolve them against. This will cause validation errors in all OpenAPI parsers.' });
  }

  return errs;
}
