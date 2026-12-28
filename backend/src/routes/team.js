/**
 * routes/team.js
 */
import { Router } from "express";
import { getTeamWorkspace, upsertMember, deleteMember, upsertRaci, validateTeamRaci } from "../controllers/teamController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getTeamWorkspace);
router.get("/validate", validateTeamRaci);
router.post("/members", upsertMember);
router.delete("/members/:id", deleteMember);
router.post("/raci", upsertRaci);

export default router;
