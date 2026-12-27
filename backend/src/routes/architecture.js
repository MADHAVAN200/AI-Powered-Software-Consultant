/**
 * routes/architecture.js
 */
import { Router } from "express";
import { getArchitecture, upsertService, deleteService, upsertAdr, validateArchitecture } from "../controllers/architectureController.js";

const router = Router({ mergeParams: true });

router.get("/", getArchitecture);
router.get("/validate", validateArchitecture);
router.post("/services", upsertService);
router.delete("/services/:id", deleteService);
router.post("/adrs", upsertAdr);

export default router;
