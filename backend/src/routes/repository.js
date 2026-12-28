/**
 * routes/repository.js
 */
import { Router } from "express";
import { getRepoWorkspace, updateMetadata, upsertPullRequest } from "../controllers/repositoryController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getRepoWorkspace);
router.post("/metadata", updateMetadata);
router.post("/pull-requests", upsertPullRequest);

export default router;
