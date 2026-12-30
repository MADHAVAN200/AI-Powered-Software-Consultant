/**
 * src/lib/modules.functions.ts
 * Type-safe TanStack Start Server Functions connecting frontend modules
 * to the Express backend and SQLite database.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireLocalAuth } from "./auth-middleware";

const projectId = z.guid();
import { fetchBackend } from "./backend.server";


// ============================================================================
// ARCHITECTURE
// ============================================================================
export const getArchitectureData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/architecture`);
  });

export const upsertArchitectureService = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      name: z.string().min(1),
      type: z.string().optional(),
      status: z.string().optional(),
      runtime: z.string().optional(),
      instances: z.number().optional(),
      latency_p95: z.number().optional(),
      cpu_pct: z.number().optional(),
      error_rate: z.number().optional(),
      dependencies: z.array(z.string()).optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/architecture/services`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

export const deleteArchitectureService = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId, id: z.string() }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/architecture/services/${data.id}`, {
      method: "DELETE",
    });
  });

// ============================================================================
// DATABASE
// ============================================================================
export const getDatabaseData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/database/workspace`);
  });

export const upsertDatabaseTable = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      schema_name: z.string().optional(),
      table_name: z.string().min(1),
      rows_count: z.number().optional(),
      size_bytes: z.string().optional(),
      description: z.string().optional(),
      columns: z.array(z.any()).optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/database/tables`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// API
// ============================================================================
export const getApiData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/api/workspace`);
  });

export const upsertApiEndpoint = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      method: z.string(),
      path: z.string().min(1),
      summary: z.string().min(1),
      version: z.string().optional(),
      category: z.string().optional(),
      status: z.string().optional(),
      auth_required: z.boolean().optional(),
      latency_ms: z.number().optional(),
      security_score: z.number().optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/api/endpoints`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// REPOSITORY
// ============================================================================
export const getRepoData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/repository/workspace`);
  });

export const upsertRepoPR = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      pr_number: z.number(),
      title: z.string().min(1),
      author: z.string().min(1),
      branch: z.string(),
      status: z.string().optional(),
      additions: z.number().optional(),
      deletions: z.number().optional(),
      ai_review_score: z.number().optional(),
      ai_summary: z.string().optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/repository/pull-requests`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// UI / UX
// ============================================================================
export const getUiuxData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/uiux/workspace`);
  });

// ============================================================================
// TEST CASES
// ============================================================================
export const getTestsData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/tests/workspace`);
  });

export const upsertTestCase = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      code: z.string().optional(),
      title: z.string().min(1),
      module: z.string().optional(),
      category: z.string().optional(),
      priority: z.string().optional(),
      risk: z.string().optional(),
      status: z.string().optional(),
      automated: z.boolean().optional(),
      tester: z.string().optional(),
      env: z.string().optional(),
      steps: z.array(z.string()).optional(),
      expected_result: z.string().optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/tests/cases`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

export const runAutomatedTests = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId, name: z.string().optional(), environment: z.string().optional() }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/tests/run`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// RISKS
// ============================================================================
export const getRisksData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/risks/workspace`);
  });

export const upsertRiskItem = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      code: z.string().optional(),
      title: z.string().min(1),
      category: z.string().optional(),
      description: z.string().optional(),
      likelihood: z.number().min(1).max(5).optional(),
      impact: z.number().min(1).max(5).optional(),
      status: z.string().optional(),
      owner: z.string().optional(),
      mitigation: z.string().optional(),
      contingency: z.string().optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/risks/items`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// KNOWLEDGE
// ============================================================================
export const getKnowledgeData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/knowledge/workspace`);
  });

export const upsertKnowledgeArticle = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      code: z.string().optional(),
      title: z.string().min(1),
      category: z.string().optional(),
      owner: z.string().optional(),
      read_time: z.string().optional(),
      tags: z.array(z.string()).optional(),
      content_md: z.string().min(1),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/knowledge/articles`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// TEAM
// ============================================================================
export const getTeamData = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/team/workspace`);
  });

export const upsertTeamMember = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: z.string().optional(),
      project_id: projectId,
      name: z.string().min(1),
      email: z.string().email(),
      role: z.string().min(1),
      capacity_pct: z.number().optional(),
      active_tasks: z.number().optional(),
      reviews_done: z.number().optional(),
      avatar_color: z.string().optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/team/members`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// CROSS-MODULE AI CONSULTATION
// ============================================================================
export const aiConsultModule = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      project_id: projectId,
      module: z.string(),
      prompt: z.string().min(1),
      history: z.array(z.any()).optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/ai/consult`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

export const aiGenerateApiSpec = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId, prompt: z.string().min(5) }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/ai/generate-api-spec`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

export const aiGenerateTestCases = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      project_id: projectId,
      feature_brief: z.string().min(10),
      category: z.string().optional(),
      count: z.number().optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/ai/generate-test-cases`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ============================================================================
// DETERMINISTIC CONSTRAINT SOLVER AUDIT & AUTO-REPAIR FUNCTIONS
// ============================================================================
export const validateArchitectureConstraints = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/architecture/validate`);
  });

export const validateDatabaseConstraints = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/database/validate`);
  });

export const repairDatabaseConstraints = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/database/repair`, {
      method: "POST",
    });
  });

export const validateApiConstraints = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/api/validate`);
  });

export const validateQaConstraints = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/tests/validate`);
  });

export const generateBvaQaTests = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      project_id: projectId,
      feature: z.string().optional(),
      parameters: z.array(z.any()).optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/tests/generate-bva`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

export const validateTeamRaciConstraints = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/team/validate`);
  });

export const validateRiskConstraints = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/projects/${data.project_id}/risks/validate`);
  });

// ============================================================================
// 5-STAGE NEURO-SYMBOLIC UNIFIED PIPELINE (LLM 10-20% + 80-90% DETERMINISTIC + 2ND VERIFICATION)
// ============================================================================
export const runNeuroSymbolicPipeline = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      project_id: projectId,
      domain: z.enum(["architecture", "database", "api", "qa", "tests", "raci", "team", "risks"]).optional(),
      input: z.union([z.string(), z.record(z.string(), z.any())]).optional(),
    }).parse(i)
  )
  .handler(async ({ data }) => {
    return fetchBackend(`/ai/pipeline`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

export const getPipelineHistory = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: projectId }).parse(i))
  .handler(async ({ data }) => {
    return fetchBackend(`/ai/pipeline/history/${data.project_id}`);
  });


