/**
 * routes/testCases.js
 */
import { Router } from "express";
import {
  getTestsWorkspace,
  upsertTestCase,
  deleteTestCase,
  executeTestRun,
  upsertDefect,
  validateTests,
  generateBvaTests,
} from "../controllers/testCasesController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getTestsWorkspace);
router.get("/validate", validateTests);
router.post("/generate-bva", generateBvaTests);
router.post("/cases", upsertTestCase);
router.delete("/cases/:id", deleteTestCase);
router.post("/run", executeTestRun);
router.post("/defects", upsertDefect);

export default router;
