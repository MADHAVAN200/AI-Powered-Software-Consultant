/**
 * routes/ai.js
 * All AI endpoints proxy to Python FastAPI service.
 */
import { Router } from "express";
import { z } from "zod";
import { validate, ProjectId } from "../middleware/validate.js";
import {
  generateOverview, generateRequirements, requirementToStories,
  acceptanceCriteria, fullAnalysis, refineRequirement,
  exportDoc, aiHealth, consult, generateApiSpec, generateTestCases,
  executePipeline, getPipelineHistory,
  getConsultations,
} from "../controllers/aiController.js";


const router = Router();
const Uuid = z.string().uuid();

router.get("/health", aiHealth);
router.get('/consultations', validate({ query: z.object({ project_id: ProjectId, module: z.string().max(40).optional() }) }), getConsultations);

router.post(
  "/generate-overview",
  validate({
    body: z.object({
      project_id:   ProjectId,
      brief:        z.string().min(20).max(6000),
      project_name: z.string().optional(),
      industry:     z.string().optional(),
    }),
  }),
  generateOverview
);

router.post(
  "/generate-requirements",
  validate({
    body: z.object({
      project_id: ProjectId,
      brief:      z.string().min(20).max(6000),
      count:      z.number().int().min(3).max(25).optional(),
      category:   z.string().optional(),
    }),
  }),
  generateRequirements
);

router.post(
  "/requirement-to-stories",
  validate({
    body: z.object({
      project_id:              ProjectId,
      requirement_id:          Uuid,
      requirement_title:       z.string().optional(),
      requirement_description: z.string().optional(),
    }),
  }),
  requirementToStories
);

router.post(
  "/acceptance-criteria",
  validate({
    body: z.object({
      project_id:     ProjectId,
      requirement_id: Uuid,
      story_text:     z.string().optional(),
    }),
  }),
  acceptanceCriteria
);

router.post(
  "/full-analysis",
  validate({
    body: z.object({
      project_id: ProjectId,
    }),
  }),
  fullAnalysis
);

router.post(
  "/refine-requirement",
  validate({
    body: z.object({
      requirement_id: Uuid,
      action: z.enum(["improve","simplify","rewrite","explain","estimate","detect_missing"]),
    }),
  }),
  refineRequirement
);

router.post(
  "/export-doc",
  validate({
    body: z.object({
      project_id: ProjectId,
      kind:       z.enum(["srs","brd","prd"]),
    }),
  }),
  exportDoc
);

router.post(
  "/consult",
  validate({
    body: z.object({
      project_id: ProjectId,
      module:     z.enum(['architecture','database','api','repository','uiux','tests','risks','knowledge','team','assistant']).optional(),
      prompt:     z.string().min(1).max(6000),
      history:    z.array(z.object({ role: z.enum(['user','assistant','ai']), text: z.string().max(6000).optional(), content: z.string().max(6000).optional() }).refine(h => Boolean(h.text || h.content), 'Message content is required')).max(100).optional(),
    }),
  }),
  consult
);

router.post(
  "/generate-api-spec",
  validate({
    body: z.object({
      project_id: ProjectId,
      prompt:     z.string().min(5),
    }),
  }),
  generateApiSpec
);

router.post(
  "/generate-test-cases",
  validate({
    body: z.object({
      project_id:    ProjectId,
      feature_brief: z.string().min(10),
      category:      z.string().optional(),
      count:         z.number().int().min(1).max(20).optional(),
    }),
  }),
  generateTestCases
);

router.post(
  "/pipeline",
  validate({
    body: z.object({
      project_id: ProjectId,
      domain:     z.enum(["architecture", "database", "api", "qa", "tests", "raci", "team", "risks"]).optional(),
      input:      z.union([z.string(), z.record(z.string(), z.any())]).optional(),
    }),
  }),
  executePipeline
);

router.get("/pipeline/history/:projectId", getPipelineHistory);

export default router;


