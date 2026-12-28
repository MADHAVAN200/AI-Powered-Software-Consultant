/**
 * routes/nfr.js
 */
import { Router } from "express";
import { validate, ProjectParams, ItemParams } from "../middleware/validate.js";
import { z } from "zod";
import { listNfrs, upsertNfr, deleteNfr } from "../controllers/nfrController.js";

const router = Router({ mergeParams: true });
const NFR_CATEGORY = z.enum([
  "performance","security","scalability","availability","accessibility",
  "localization","maintainability","compliance","monitoring","logging",
  "backup","recovery","encryption",
]);
const Body = z.object({
  id:               z.string().uuid().optional(),
  category:         NFR_CATEGORY,
  metric:           z.string().min(1).max(200),
  target_value:     z.string().max(200).optional().nullable(),
  description:      z.string().max(2000).optional().nullable(),
  current_baseline: z.string().max(200).optional().nullable(),
  estimated_effort: z.number().int().optional().nullable(),
  priority:         z.enum(["critical","high","medium","low"]).optional(),
  notes:            z.string().max(2000).optional().nullable(),
});

router.get("/",       validate({ params: ProjectParams }), listNfrs);
router.post("/",      validate({ params: ProjectParams, body: Body }), upsertNfr);
router.delete("/:id", validate({ params: ItemParams }), deleteNfr);

export default router;
