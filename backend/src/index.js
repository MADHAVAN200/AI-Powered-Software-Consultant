/**
 * index.js — Backend entry point
 * Runs schema migrations then starts the Express server.
 */
import app from "./app.js";
import { env } from "./config/env.js";
import { installShutdown } from "./shutdown.js";
import { ensureIndexes, closeDatabase } from "./config/db.js";

const PORT = Number(env.PORT);

async function main() {
  try {
    // Apply DB indexes & missing columns
    await ensureIndexes();

    const server = app.listen(PORT, () => {
      console.log(`\n🚀  AI Consultant Backend running`);
      console.log(`   ▶  http://localhost:${PORT}/api/v1/health`);
      console.log(`   ▶  Environment: ${env.NODE_ENV}`);
      console.log(`   ▶  AI Service:  ${env.AI_SERVICE_URL}\n`);
    });
    installShutdown(server, closeDatabase);
    server.on("error", () => { console.error(JSON.stringify({event:"server_listen_failed"})); process.exit(1); });
  } catch (err) {
    console.error("❌  Failed to start server:", err);
    process.exit(1);
  }
}

main();
