/**
 * routes/approvals.js
 */
import { Router } from "express";
import { validate, ProjectParams, ItemParams } from "../middleware/validate.js";
import { z } from "zod";
import { listApprovals, upsertApproval, deleteApproval } from "../controllers/approvalsController.js";

const router = Router({ mergeParams: true });
const Body = z.object({
  id:             z.string().uuid().optional(),
  requirement_id: z.string().uuid().optional().nullable(),
  stage:          z.enum(["business_review","technical_review","architecture_review","qa_review","client_approval"]),
  status:         z.enum(["pending","approved","rejected","changes_requested"]).optional(),
  comments:       z.string().max(2000).optional().nullable(),
  reviewer_name:  z.string().max(200).optional().nullable(),
});

router.get("/",       validate({ params: ProjectParams }), listApprovals);
router.post("/",      validate({ params: ProjectParams, body: Body }), upsertApproval);
router.delete("/:id", validate({ params: ItemParams }), deleteApproval);

export default router;
