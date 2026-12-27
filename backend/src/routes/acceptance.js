/**
 * routes/acceptance.js
 */
import { Router } from "express";
import { validate, ProjectParams, ItemParams } from "../middleware/validate.js";
import { z } from "zod";
import { listAcceptance, createAcceptance, deleteAcceptance } from "../controllers/acceptanceController.js";

const router = Router({ mergeParams: true });
const Body = z.object({
  requirement_id: z.string().uuid().optional().nullable(),
  story_id:       z.string().uuid().optional().nullable(),
  given_text:     z.string().min(1).max(1000),
  when_text:      z.string().min(1).max(1000),
  then_text:      z.string().min(1).max(1000),
});

router.get("/",       validate({ params: ProjectParams }), listAcceptance);
router.post("/",      validate({ params: ProjectParams, body: Body }), createAcceptance);
router.delete("/:id", validate({ params: ItemParams }), deleteAcceptance);

export default router;
