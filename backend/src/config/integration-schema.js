export const integrationSchema = `
CREATE TABLE IF NOT EXISTS app_connections (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('github','jira')),
  config_json TEXT NOT NULL,
  credential_ciphertext TEXT NOT NULL,
  snapshot_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'connected',
  last_synced_at TEXT,
  last_error TEXT,
  updated_by TEXT NOT NULL REFERENCES accounts(id),
  updated_at TEXT NOT NULL,
  lease_token TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(project_id,provider)
);
CREATE TABLE IF NOT EXISTS jira_demo_issues (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  issue_key TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  issue_type TEXT NOT NULL,
  priority TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(project_id, issue_key)
);
`;
