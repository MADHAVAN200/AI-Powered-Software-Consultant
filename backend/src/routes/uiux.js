/**
 * routes/uiux.js
 */
import { Router } from "express";
import { getUiuxWorkspace, upsertScreen, addAuditFinding } from "../controllers/uiuxController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getUiuxWorkspace);
router.post("/screens", upsertScreen);
router.post("/audits", addAuditFinding);

export default router;
