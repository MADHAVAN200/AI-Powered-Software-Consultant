import { get } from "../config/db.js";
/**
 * routes/index.js
 * Aggregates all route modules under /api/v1/projects/:pid/...
 */
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import authRouter from './auth.js';
import accountsRouter from './accounts.js';
import mfaRouter from './mfa.js';
import recordsRouter from './records.js';
import connectionsRouter from './connections.js';
import { projectAccess, aiProjectAccess } from '../middleware/project-access.js';

import requirementsRouter from "./requirements.js";
import overviewRouter     from "./overview.js";
import stakeholdersRouter from "./stakeholders.js";
import storiesRouter      from "./stories.js";
import acceptanceRouter   from "./acceptance.js";
import nfrRouter          from "./nfr.js";
import approvalsRouter    from "./approvals.js";
import aiRouter           from "./ai.js";
import architectureRouter from "./architecture.js";
import databaseRouter     from "./database.js";
import apiModuleRouter    from "./apiModule.js";
import repositoryRouter   from "./repository.js";
import uiuxRouter         from "./uiux.js";
import testCasesRouter    from "./testCases.js";
import risksRouter        from "./risks.js";
import knowledgeRouter    from "./knowledge.js";
import teamRouter         from "./team.js";

const router = Router();
router.use('/auth', authRouter);
router.use('/auth/mfa', mfaRouter);
router.use('/accounts', accountsRouter);
router.use('/projects/:pid', requireAuth, projectAccess);
router.use('/projects/:pid/records', recordsRouter);
router.use('/projects/:pid/connections', connectionsRouter);

// All project-scoped routes require auth
router.use("/projects/:pid/requirements", requireAuth, requirementsRouter);
router.use("/projects/:pid/overview",     requireAuth, overviewRouter);
router.use("/projects/:pid/stakeholders", requireAuth, stakeholdersRouter);
router.use("/projects/:pid/stories",      requireAuth, storiesRouter);
router.use("/projects/:pid/acceptance",   requireAuth, acceptanceRouter);
router.use("/projects/:pid/nfr",          requireAuth, nfrRouter);
router.use("/projects/:pid/approvals",    requireAuth, approvalsRouter);

// Platform modules
router.use("/projects/:pid/architecture", requireAuth, architectureRouter);
router.use("/projects/:pid/database",     requireAuth, databaseRouter);
router.use("/projects/:pid/api",          requireAuth, apiModuleRouter);
router.use("/projects/:pid/repository",   requireAuth, repositoryRouter);
router.use("/projects/:pid/uiux",         requireAuth, uiuxRouter);
router.use("/projects/:pid/tests",        requireAuth, testCasesRouter);
router.use("/projects/:pid/risks",        requireAuth, risksRouter);
router.use("/projects/:pid/knowledge",    requireAuth, knowledgeRouter);
router.use("/projects/:pid/team",         requireAuth, teamRouter);

// AI routes (proxied — no project scope needed for some)
router.use("/ai", requireAuth, aiProjectAccess, aiRouter);

// Readiness checks the configured database, not just the HTTP process.
router.get('/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await get('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1');
    res.json({status:'ready'});
  } catch {
    res.status(503).json({status:'unavailable'});
  }
});

// API health
router.get("/health", (req, res) => {
  res.json({ status: "ok", service: "ai-consultant-backend", timestamp: new Date().toISOString() });
});

export default router;

