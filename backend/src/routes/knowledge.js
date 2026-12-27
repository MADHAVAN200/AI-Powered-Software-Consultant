/**
 * routes/knowledge.js
 */
import { Router } from "express";
import { getKnowledgeWorkspace, upsertArticle, deleteArticle, searchKnowledge } from "../controllers/knowledgeController.js";

const router = Router({ mergeParams: true });

router.get("/workspace", getKnowledgeWorkspace);
router.post("/articles", upsertArticle);
router.delete("/articles/:id", deleteArticle);
router.get("/search", searchKnowledge);

export default router;
