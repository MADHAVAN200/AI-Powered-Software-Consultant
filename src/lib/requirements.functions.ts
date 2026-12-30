import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireLocalAuth } from "./auth-middleware";

const uuid = z.string().uuid();

const PRIORITY = z.enum(["critical", "high", "medium", "low"]);
const COMPLEXITY = z.enum(["easy", "medium", "hard"]);
const BIZ_VALUE = z.enum(["high", "medium", "low"]);
const REQ_STATUS = z.enum(["draft", "review", "approved", "rejected", "implemented"]);
const CATEGORY = z.enum(["functional", "non_functional", "business"]);
const STORY_STATUS = z.enum(["draft", "ready", "in_progress", "done", "blocked"]);
const NFR_CATEGORY = z.enum([
  "performance", "security", "scalability", "availability", "accessibility",
  "localization", "maintainability", "compliance", "monitoring", "logging",
  "backup", "recovery", "encryption",
]);
const APPROVAL_STAGE = z.enum([
  "business_review", "technical_review", "architecture_review", "qa_review", "client_approval",
]);
const APPROVAL_STATUS = z.enum(["pending", "approved", "rejected", "changes_requested"]);

import { fetchBackend } from "./backend.server";
async function projectFor(context: any, table: string, id: string): Promise<string> {
  const { data, error } = await context.db.from(table).select('project_id').eq('id', id).single();
  if (error || !data) throw new Error('Record not found or access denied');
  return data.project_id;
}


// ================= Overview =================
export const getRequirementsWorkspace = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) => z.object({ project_id: z.guid() }).parse(input))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${data.project_id}/requirements/workspace`);
  });

const OverviewInput = z.object({
  project_id: z.guid(),
  client_name: z.string().max(200).optional().nullable(),
  business_domain: z.string().max(200).optional().nullable(),
  industry: z.string().max(200).optional().nullable(),
  project_type: z.string().max(200).optional().nullable(),
  expected_users: z.string().max(200).optional().nullable(),
  expected_traffic: z.string().max(200).optional().nullable(),
  tech_preference: z.string().max(500).optional().nullable(),
  methodology: z.string().max(200).optional().nullable(),
  timeline: z.string().max(200).optional().nullable(),
  budget: z.string().max(200).optional().nullable(),
  risk_level: z.string().max(200).optional().nullable(),
  problem_statement: z.string().max(4000).optional().nullable(),
  current_challenges: z.string().max(4000).optional().nullable(),
  business_opportunity: z.string().max(4000).optional().nullable(),
  expected_outcome: z.string().max(4000).optional().nullable(),
  ai_consultant_summary: z.string().max(4000).optional().nullable(),
  priority: PRIORITY.optional(),
  status: z.string().max(50).optional(),
  version: z.string().max(50).optional(),
  progress: z.number().int().min(0).max(100).optional(),
});

export const upsertOverview = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) => OverviewInput.parse(input))
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/projects/${data.project_id}/overview`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
    return res.data;
  });

// ================= Stakeholders =================
export const upsertStakeholder = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) =>
    z.object({
      id: uuid.optional(),
      project_id: z.guid(),
      role: z.string().min(1).max(100),
      person_name: z.string().min(1).max(200),
      email: z.string().email().max(200).optional().or(z.literal("")).nullable(),
      notes: z.string().max(1000).optional().nullable(),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/projects/${data.project_id}/stakeholders`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return res.data;
  });

export const deleteStakeholder = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${await projectFor(context, "stakeholders", data.id)}/stakeholders/${data.id}`, {
      method: "DELETE",
    });
  });

// ================= Requirements =================
// Older imported requirements have stable prefixed IDs.
const requirementId = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
const RequirementInput = z.object({
  id: requirementId.optional(),
  project_id: z.guid(),
  code: z.string().min(1).max(50).optional(),
  title: z.string().min(1).max(300),
  description: z.string().max(6000).optional().nullable(),
  priority: PRIORITY.optional(),
  complexity: COMPLEXITY.nullable().optional(),
  business_value: BIZ_VALUE.nullable().optional(),
  status: REQ_STATUS.optional(),
  category: CATEGORY.optional(),
  module: z.string().max(200).optional().nullable(),
  business_rule: z.string().max(2000).optional().nullable(),
  inputs: z.string().max(2000).optional().nullable(),
  outputs: z.string().max(2000).optional().nullable(),
  validation: z.string().max(2000).optional().nullable(),
  ai_estimated_effort: z.string().max(200).optional().nullable(),
  tags: z.array(z.string().max(50)).max(30).optional(),
});

export const upsertRequirement = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => RequirementInput.parse(i))
  .handler(async ({ data, context }) => {
    if (data.id) {
      const res = await fetchBackend(`/projects/${data.project_id}/requirements/${data.id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      return res.data;
    }
    const res = await fetchBackend(`/projects/${data.project_id}/requirements`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return res.data;
  });

export const deleteRequirement = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ id: requirementId }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${await projectFor(context, "requirements", data.id)}/requirements/${data.id}`, {
      method: "DELETE",
    });
  });

// ================= User Stories =================
export const upsertStory = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: uuid.optional(),
      project_id: z.guid(),
      requirement_id: uuid.optional().nullable(),
      code: z.string().max(50).optional(),
      as_role: z.string().min(1).max(200),
      i_want: z.string().min(1).max(1000),
      so_that: z.string().max(1000).optional().nullable(),
      priority: PRIORITY.optional(),
      sprint: z.string().max(100).optional().nullable(),
      epic: z.string().max(200).optional().nullable(),
      status: STORY_STATUS.optional(),
      story_points: z.number().int().min(0).max(100).optional().nullable(),
      risk: z.string().max(500).optional().nullable(),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    if (data.id) {
      const res = await fetchBackend(`/projects/${data.project_id}/stories/${data.id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      return res.data;
    }
    const res = await fetchBackend(`/projects/${data.project_id}/stories`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return res.data;
  });

export const deleteStory = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${await projectFor(context, "user_stories", data.id)}/stories/${data.id}`, {
      method: "DELETE",
    });
  });

// ================= Acceptance Criteria =================
export const upsertAcceptance = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: uuid.optional(),
      project_id: z.guid(),
      requirement_id: uuid.optional().nullable(),
      story_id: uuid.optional().nullable(),
      given_text: z.string().min(1).max(1000),
      when_text: z.string().min(1).max(1000),
      then_text: z.string().min(1).max(1000),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/projects/${data.project_id}/acceptance`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return res.data;
  });

export const deleteAcceptance = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${await projectFor(context, "acceptance_criteria", data.id)}/acceptance/${data.id}`, {
      method: "DELETE",
    });
  });

// ================= NFRs =================
export const upsertNfr = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: uuid.optional(),
      project_id: z.guid(),
      category: NFR_CATEGORY,
      metric: z.string().min(1).max(200),
      target_value: z.string().max(200).optional().nullable(),
      description: z.string().max(2000).optional().nullable(),
      priority: PRIORITY.optional(),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/projects/${data.project_id}/nfr`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return res.data;
  });

export const deleteNfr = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${await projectFor(context, "non_functional_requirements", data.id)}/nfr/${data.id}`, {
      method: "DELETE",
    });
  });

// ================= Approvals =================
export const upsertApproval = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      id: uuid.optional(),
      project_id: z.guid(),
      requirement_id: uuid.optional().nullable(),
      stage: APPROVAL_STAGE,
      reviewer_name: z.string().max(200).optional().nullable(),
      status: APPROVAL_STATUS.optional(),
      comments: z.string().max(2000).optional().nullable(),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/projects/${data.project_id}/approvals`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return res.data;
  });

export const deleteApproval = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/projects/${await projectFor(context, "approvals", data.id)}/approvals/${data.id}`, {
      method: "DELETE",
    });
  });

// ================= Comments =================
export const addComment = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) =>
    z.object({
      project_id: z.guid(),
      requirement_id: uuid,
      body: z.string().min(1).max(4000),
      author_name: z.string().max(200).optional().nullable(),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/projects/${data.project_id}/requirements/${data.requirement_id}/comments`, {
      method: "POST",
      body: JSON.stringify({
        body: data.body,
        author_name: data.author_name,
      }),
    });
    return res.data;
  });

// ================= AI: generate consultant summary =================
export const aiGenerateOverview = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: z.guid(), brief: z.string().min(20).max(6000) }).parse(i))
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/ai/generate-overview`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    // The Python service returns the generated overview fields. The Node backend upserts it into the DB and returns the overview row.
    return res;
  });

// ================= AI: generate requirements from brief =================
export const aiGenerateRequirements = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: z.guid(), brief: z.string().min(20).max(6000), count: z.number().int().min(3).max(25).optional() }).parse(i))
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/ai/generate-requirements`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    // The backend inserts them and returns the array of created requirements
    return res;
  });

// ================= AI: convert requirement -> stories =================
export const aiRequirementToStories = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ requirement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/ai/requirement-to-stories`, {
      method: "POST",
      body: JSON.stringify({
        project_id: await projectFor(context, "requirements", data.requirement_id),
        requirement_id: data.requirement_id,
      }),
    });
    return res;
  });

// ================= AI: generate acceptance criteria =================
export const aiAcceptanceCriteria = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ requirement_id: uuid }).parse(i))
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/ai/acceptance-criteria`, {
      method: "POST",
      body: JSON.stringify({
        project_id: await projectFor(context, "requirements", data.requirement_id),
        requirement_id: data.requirement_id,
      }),
    });
    return res;
  });

// ================= AI: full analysis =================
export const aiFullAnalysis = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: z.guid() }).parse(i))
  .handler(async ({ data, context }) => {
    const res = await fetchBackend(`/ai/full-analysis`, {
      method: "POST",
      body: JSON.stringify({
        project_id: data.project_id,
      }),
    });
    return res;
  });

// ================= AI: improve/simplify/explain requirement =================
export const aiRefineRequirement = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({
    requirement_id: uuid,
    action: z.enum(["improve", "simplify", "rewrite", "explain", "estimate", "detect_missing"]),
  }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/ai/refine-requirement`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });

// ================= Export SRS / BRD =================
export const exportRequirementsDoc = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((i: unknown) => z.object({ project_id: z.guid(), kind: z.enum(["srs", "brd"]) }).parse(i))
  .handler(async ({ data, context }) => {
    return fetchBackend(`/ai/export-doc`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  });
