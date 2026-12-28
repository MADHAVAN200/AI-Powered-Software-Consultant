/**
 * routes/stories.js
 */
import { Router } from "express";
import { validate, ProjectParams, ItemParams } from "../middleware/validate.js";
import { z } from "zod";
import { listStories, getStory, upsertStory, deleteStory } from "../controllers/storiesController.js";

const router = Router({ mergeParams: true });
const Body = z.object({
  id:             z.string().uuid().optional(),
  requirement_id: z.string().uuid().optional().nullable(),
  code:           z.string().max(50).optional(),
  as_role:        z.string().min(1).max(200),
  i_want:         z.string().min(1).max(1000),
  so_that:        z.string().max(1000).optional().nullable(),
  priority:       z.enum(["critical","high","medium","low"]).optional(),
  sprint:         z.string().max(100).optional().nullable(),
  epic:           z.string().max(200).optional().nullable(),
  status:         z.enum(["draft","ready","in_progress","done","blocked"]).optional(),
  story_points:   z.number().int().min(0).max(100).optional().nullable(),
  risk:           z.string().max(500).optional().nullable(),
});

router.get("/",       validate({ params: ProjectParams }), listStories);
router.post("/",      validate({ params: ProjectParams, body: Body }), upsertStory);
router.get("/:id",    validate({ params: ItemParams }), getStory);
router.patch("/:id",  validate({ params: ItemParams, body: Body.partial() }), upsertStory);
router.delete("/:id", validate({ params: ItemParams }), deleteStory);

export default router;
