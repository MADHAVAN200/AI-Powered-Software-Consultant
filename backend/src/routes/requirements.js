/**
 * routes/requirements.js
 */
import { Router } from "express";
import { validate, Uuid, PaginationQuery, ProjectParams, ItemParams } from "../middleware/validate.js";
import { z } from "zod";
import {
  getWorkspace, listRequirements, getRequirement,
  createRequirement, updateRequirement, deleteRequirement,
  addComment, getVersions,
} from "../controllers/requirementsController.js";

const RequirementParams = ItemParams.extend({id:z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)});
const router = Router({ mergeParams: true });

// Workspace (all entities for a project in one call)
router.get("/workspace", getWorkspace);

// Requirements CRUD
router.get(
  "/",
  validate({ params: ProjectParams, query: PaginationQuery }),
  listRequirements
);

router.post(
  "/",
  validate({
    params: ProjectParams,
    body: z.object({
      code:                z.string().max(50).optional(),
      title:               z.string().min(1).max(300),
      description:         z.string().max(6000).optional().nullable(),
      priority:            z.enum(["critical","high","medium","low"]).optional(),
      status:              z.enum(["draft","review","approved","rejected","implemented"]).optional(),
      category:            z.enum(["functional","non_functional","business"]).optional(),
      complexity:          z.enum(["easy","medium","hard"]).optional().nullable(),
      business_value:      z.enum(["high","medium","low"]).optional().nullable(),
      module:              z.string().max(200).optional().nullable(),
      inputs:              z.string().max(2000).optional().nullable(),
      outputs:             z.string().max(2000).optional().nullable(),
      validation:          z.string().max(2000).optional().nullable(),
      ai_estimated_effort: z.string().max(200).optional().nullable(),
      business_rule:       z.string().max(2000).optional().nullable(),
      ai_tags:             z.array(z.string().max(50)).max(30).optional(),
    }),
  }),
  createRequirement
);

router.get(
  "/:id",
  validate({ params: RequirementParams }),
  getRequirement
);

router.patch(
  "/:id",
  validate({
    params: RequirementParams,
    body: z.object({
      title:               z.string().min(1).max(300).optional(),
      description:         z.string().max(6000).optional().nullable(),
      priority:            z.enum(["critical","high","medium","low"]).optional(),
      status:              z.enum(["draft","review","approved","rejected","implemented"]).optional(),
      category:            z.enum(["functional","non_functional","business"]).optional(),
      complexity:          z.enum(["easy","medium","hard"]).optional().nullable(),
      business_value:      z.enum(["high","medium","low"]).optional().nullable(),
      module:              z.string().max(200).optional().nullable(),
      inputs:              z.string().max(2000).optional().nullable(),
      outputs:             z.string().max(2000).optional().nullable(),
      validation:          z.string().max(2000).optional().nullable(),
      ai_estimated_effort: z.string().max(200).optional().nullable(),
      business_rule:       z.string().max(2000).optional().nullable(),
      ai_tags:             z.array(z.string().max(50)).max(30).optional(),
    }),
  }),
  updateRequirement
);

router.delete(
  "/:id",
  validate({ params: RequirementParams }),
  deleteRequirement
);

// Comments
router.post(
  "/:id/comments",
  validate({
    params: RequirementParams,
    body: z.object({
      body:        z.string().min(1).max(4000),
      author_name: z.string().max(200).optional().nullable(),
      parent_id:   z.string().uuid().optional().nullable(),
    }),
  }),
  addComment
);

// Version history
router.get(
  "/:id/versions",
  validate({ params: RequirementParams }),
  getVersions
);

export default router;
