/**
 * routes/database.js
 */
import { Router } from "express";
import { getDatabaseWorkspace, upsertTable, deleteTable, addSlowQuery, validateDatabase, repairDatabase } from "../controllers/databaseController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getDatabaseWorkspace);
router.get("/validate", validateDatabase);
router.post("/repair", repairDatabase);
router.post("/tables", upsertTable);
router.delete("/tables/:id", deleteTable);
router.post("/slow-queries", addSlowQuery);

export default router;
