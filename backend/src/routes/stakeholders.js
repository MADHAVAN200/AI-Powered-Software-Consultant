/**
 * routes/stakeholders.js
 */
import { Router } from "express";
import { validate, ProjectParams, ItemParams } from "../middleware/validate.js";
import { z } from "zod";
import { listStakeholders, upsertStakeholder, deleteStakeholder } from "../controllers/stakeholdersController.js";

const router = Router({ mergeParams: true });
const Body = z.object({
  id:          z.string().uuid().optional(),
  role:        z.string().min(1).max(100),
  person_name: z.string().min(1).max(200),
  email:       z.string().email().max(200).optional().or(z.literal("")).nullable(),
  notes:       z.string().max(1000).optional().nullable(),
});

router.get("/",    validate({ params: ProjectParams }), listStakeholders);
router.post("/",   validate({ params: ProjectParams, body: Body }), upsertStakeholder);
router.delete("/:id", validate({ params: ItemParams }), deleteStakeholder);

export default router;
