// Storage contracts, not sample business data. Only these tables are exposed.
export const moduleTables = {
  architecture: ["architecture_services", "architecture_events", "architecture_adrs"],
  database: ["database_tables", "database_columns", "database_indexes", "database_slow_queries"],
  api: ["api_endpoints", "api_specs"],
  repository: ["repo_metadata", "repo_folders", "repo_pull_requests"],
  uiux: ["ui_screens", "ui_audits"],
  tests: ["test_cases", "test_runs", "test_defects"],
  risks: ["project_risks"],
  knowledge: ["knowledge_articles", "knowledge_decisions"],
  team: ["team_members", "team_raci"],
};
export const writableModules = {
  project_manager: Object.keys(moduleTables),
  developer: ["architecture", "database", "api", "repository"],
  business_analyst: ["knowledge"],
  qa_engineer: ["tests", "risks"],
  designer: ["uiux"],
  client: [],
};
