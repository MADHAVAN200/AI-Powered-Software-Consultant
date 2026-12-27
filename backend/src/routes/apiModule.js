/**
 * routes/apiModule.js
 */
import { Router } from "express";
import { getApiWorkspace, upsertEndpoint, deleteEndpoint, upsertSpec, validateApi } from "../controllers/apiModuleController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getApiWorkspace);
router.get("/validate", validateApi);
router.post("/endpoints", upsertEndpoint);
router.delete("/endpoints/:id", deleteEndpoint);
router.post("/specs", upsertSpec);

export default router;
