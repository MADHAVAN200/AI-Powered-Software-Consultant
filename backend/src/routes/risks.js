/**
 * routes/risks.js
 */
import { Router } from "express";
import { getRisksWorkspace, upsertRisk, deleteRisk, validateRisks } from "../controllers/risksController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getRisksWorkspace);
router.get("/validate", validateRisks);
router.post("/items", upsertRisk);
router.delete("/items/:id", deleteRisk);

export default router;
