import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sqlite3 from 'sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const children = [];
let isCleaningUp = false;

function log(prefix, colorCode, data) {
  const lines = data.toString().split('\n');
  lines.forEach(line => {
    const trimmed = line.replace(/[\r\n]+/g, '');
    if (trimmed) {
      console.log(`\x1b[${colorCode}m${prefix}\x1b[0m ${trimmed}`);
    }
  });
}

function logStderr(name, colorCode, data) {
  const lines = data.toString().split('\n');
  lines.forEach(line => {
    const trimmed = line.replace(/[\r\n]+/g, '');
    if (!trimmed) return;
    if (/^\s*(INFO:|.*\s\[INFO\]\s)/.test(trimmed)) {
      console.log(`\x1b[${colorCode}m[${name}]\x1b[0m ${trimmed}`);
    } else if (/^\s*(WARNING:|WARN:|.*\s\[WARNING\]\s)/.test(trimmed)) {
      console.log(`\x1b[33m[${name} WARN]\x1b[0m ${trimmed}`);
    } else {
      console.log(`\x1b[31m[${name} ERR]\x1b[0m ${trimmed}`);
    }
  });
}

function startProcess(name, colorCode, command, args, cwd) {
  console.log(`\x1b[33m[Manager] Starting ${name}...\x1b[0m`);
  const child = spawn(command, args, {
    cwd,
    shell: true,
    env: {
      ...process.env,
      FORCE_COLOR: 'true',
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    }
  });

  child.stdout.on('data', (data) => log(`[${name}]`, colorCode, data));
  child.stderr.on('data', (data) => logStderr(name, colorCode, data));

  child.on('close', (code) => {
    if (!isCleaningUp) {
      console.log(`\x1b[31m[Manager] ${name} exited with code ${code}. Stopping other services...\x1b[0m`);
      cleanup();
      process.exit(code ?? 1);
    }
  });

  children.push(child);
  return child;
}

function cleanup() {
  if (isCleaningUp) return;
  isCleaningUp = true;
  console.log('\x1b[33m[Manager] Stopping all services...\x1b[0m');
  children.forEach(child => {
    if (child.pid) {
      try {
        if (process.platform === 'win32') {
          // On Windows, kill process tree to clean up watch processes / shell wrappers
          spawn('taskkill', ['/F', '/T', '/PID', child.pid.toString()], { shell: true });
        } else {
          child.kill('SIGTERM');
        }
      } catch (e) {
        // Ignore process killing errors
      }
    }
  });
}

process.on('SIGINT', () => {
  cleanup();
  setTimeout(() => process.exit(0), 500);
});
process.on('SIGTERM', () => {
  cleanup();
  setTimeout(() => process.exit(0), 500);
});

function printAccountStatus() {
  const dbPath = path.resolve(process.env.DB_PATH || path.join(__dirname, 'db.sqlite3'));
  if (!fs.existsSync(dbPath)) return;
  const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
    if (err) return;
    db.all(
      'SELECT email, role, disabled FROM accounts ORDER BY created_at ASC LIMIT 20',
      (queryErr, rows) => {
        db.close();
        if (queryErr) return;
        console.log('\x1b[33m[Manager] Workspace accounts (passwords are salted hashes and are never displayed):\x1b[0m');
        if (!rows || rows.length === 0) {
          console.log('\x1b[33m[Manager]   No accounts found in SQLite yet. Create one in PowerShell:\x1b[0m');
          console.log("\x1b[33m[Manager]   $env:ACCOUNT_PASSWORD='YourStrongPassword15+'; node scripts/create-account.mjs you@example.org 'Workspace Admin' project_manager; Remove-Item Env:ACCOUNT_PASSWORD\x1b[0m");
        } else {
          rows.forEach((row) => {
            const status = row.disabled ? 'disabled' : 'active';
            console.log(`\x1b[33m[Manager]   - ${row.email} (${row.role}, ${status})\x1b[0m`);
          });
        }
      },
    );
  });
}

// Color codes: 36=Cyan, 35=Magenta, 32=Green
printAccountStatus();
startProcess('Backend', '35', 'node', ['--watch', 'src/index.js'], path.join(__dirname, 'backend'));
startProcess('AI Service', '32', 'python', ['run.py'], path.join(__dirname, 'ai_service'));
startProcess('Frontend', '36', 'npx', ['vite', 'dev', '--port', '8080', '--host'], __dirname);
