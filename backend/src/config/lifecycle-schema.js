export const lifecycleSchema = `
CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS account_recovery (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS security_events (
 id TEXT PRIMARY KEY, actor_id TEXT, action TEXT NOT NULL, target_id TEXT,
 metadata TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS security_events_time ON security_events(created_at);
CREATE TRIGGER IF NOT EXISTS security_events_no_update BEFORE UPDATE ON security_events
BEGIN SELECT RAISE(ABORT, 'Security events are append only'); END;
CREATE TRIGGER IF NOT EXISTS security_events_no_delete BEFORE DELETE ON security_events
BEGIN SELECT RAISE(ABORT, 'Security events are append only'); END;
CREATE TABLE IF NOT EXISTS record_sequences (
 project_id TEXT NOT NULL, namespace TEXT NOT NULL, value INTEGER NOT NULL,
 PRIMARY KEY(project_id,namespace)
);
INSERT OR IGNORE INTO schema_migrations VALUES(1,datetime('now'));
CREATE TABLE IF NOT EXISTS account_mfa (
 user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 secret_ciphertext TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0,
 expires_at TEXT NOT NULL, last_counter INTEGER
);
CREATE TABLE IF NOT EXISTS mfa_backup_codes (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL, PRIMARY KEY(user_id,code_hash)
);
`;
