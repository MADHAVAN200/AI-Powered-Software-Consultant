/**
 * routes/overview.js
 */
import { Router } from "express";
import { validate, ProjectParams } from "../middleware/validate.js";
import { z } from "zod";
import { getOverview, upsertOverview } from "../controllers/overviewController.js";

const router = Router({ mergeParams: true });

const OverviewBody = z.object({
  client_name:           z.string().max(200).optional().nullable(),
  business_domain:       z.string().max(200).optional().nullable(),
  industry:              z.string().max(200).optional().nullable(),
  project_type:          z.string().max(200).optional().nullable(),
  expected_users:        z.string().max(200).optional().nullable(),
  expected_traffic:      z.string().max(200).optional().nullable(),
  tech_preference:       z.string().max(500).optional().nullable(),
  methodology:           z.string().max(200).optional().nullable(),
  timeline:              z.string().max(200).optional().nullable(),
  budget:                z.string().max(200).optional().nullable(),
  risk_level:            z.enum(["low","medium","high","critical"]).optional().nullable(),
  problem_statement:     z.string().max(4000).optional().nullable(),
  current_challenges:    z.string().max(4000).optional().nullable(),
  business_opportunity:  z.string().max(4000).optional().nullable(),
  expected_outcome:      z.string().max(4000).optional().nullable(),
  ai_consultant_summary: z.string().max(4000).optional().nullable(),
  priority:              z.enum(["critical","high","medium","low"]).optional(),
  status:                z.string().max(50).optional(),
  version:               z.string().max(50).optional(),
  progress:              z.number().int().min(0).max(100).optional(),
});

router.get("/", validate({ params: ProjectParams }), getOverview);
router.put("/", validate({ params: ProjectParams, body: OverviewBody }), upsertOverview);

export default router;
