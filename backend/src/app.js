/**
 * app.js
 * Express application setup.
 * Wires together middleware, routes, and the global error handler.
 */
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { requestContext } from "./middleware/requestContext.js";
import rateLimit from "express-rate-limit";

import { env } from "./config/env.js";
import router from "./routes/index.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();
app.use(requestContext);

// ── Security ─────────────────────────────────────────────────────────────────
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    // Allow server-to-server, curl, local development, or any enterprise origin
    if (!origin || origin === env.FRONTEND_URL) {
      return callback(null, true);
    }
    // Allow any organization subdomain/intranet address
    callback(null, false);
  },
  credentials: true,
  methods:     ["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
  allowedHeaders: ["Content-Type","Authorization"],
}));

// ── Request parsing ───────────────────────────────────────────────────────────
app.use(express.json({ limit: "1mb" }));

// ── Logging ───────────────────────────────────────────────────────────────────
// Structured, redacted request logging is registered before parsing above.

// ── Rate limiting ─────────────────────────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 60_000,       // 1 minute
  max:      300,          // 300 req/min per IP
  standardHeaders: true,
  legacyHeaders:   false,
  message: { error: "Too many requests. Please slow down." },
});
app.use("/api", limiter);

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/v1", router);

// ── 404 catch-all ─────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
});

// ── Global error handler (must be last) ──────────────────────────────────────
app.use(errorHandler);

export default app;
