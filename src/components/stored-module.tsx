import { RecordsLoading } from "@/components/record-panel";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCurrentProject } from "@/hooks/use-current-project";
import { getModuleRecords, saveModuleRecord } from "@/lib/records.functions";
import { PageHeader } from "@/routes/_authenticated/route";
import { MainList, type Layout, type Entry } from "./main-list";

const layouts = {
  architecture: {
    table: "architecture_services",
    item: "service",
    columns: ["name", "type", "runtime"],
    fields: [
      { key: "name", label: "Service name", required: true },
      { key: "type", label: "Type" },
      { key: "runtime", label: "Runtime" },
      { key: "purpose", label: "Business purpose", type: "long" },
      { key: "responsible", label: "Service owner" },
      {
        key: "status",
        label: "Delivery stage",
        choices: ["Planned", "In development", "In production", "Retired"],
      },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  database: {
    table: "database_tables",
    item: "table",
    columns: ["table_name", "description"],
    fields: [
      { key: "table_name", label: "Table name", required: true },
      { key: "description", label: "Description", type: "long" },
      { key: "schema_name", label: "Schema" },
      { key: "responsible", label: "Data owner" },
      {
        key: "data_classification",
        label: "Data sensitivity",
        choices: ["Public", "Internal", "Confidential", "Restricted"],
      },
      { key: "retention_policy", label: "How long to keep the data" },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  api: {
    table: "api_endpoints",
    item: "endpoint",
    columns: ["path", "method", "summary"],
    fields: [
      { key: "path", label: "Path", required: true },
      {
        key: "method",
        label: "Method",
        required: true,
        choices: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
      },
      { key: "summary", label: "Description", type: "long", required: true },
      { key: "version", label: "Version" },
      { key: "responsible", label: "API owner" },
      { key: "access_policy", label: "Who can use this endpoint" },
      {
        key: "status",
        label: "Lifecycle",
        choices: ["Proposed", "In development", "Active", "Deprecated", "Retired"],
      },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  repository: {
    table: "repo_metadata",
    item: "repository",
    provider: "github",
    columns: ["repo_url", "default_branch"],
    fields: [
      {
        key: "repo_url",
        label: "Repository URL",
        type: "url",
        required: true,
        hint: "Use a repository address without tokens or passwords.",
      },
      { key: "default_branch", label: "Default branch" },
      { key: "purpose", label: "What this repository contains", type: "long" },
      { key: "responsible", label: "Maintainer" },
      { key: "visibility", label: "Visibility", choices: ["Private", "Internal", "Public"] },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  uiux: {
    table: "ui_screens",
    item: "screen",
    columns: ["name", "route", "status"],
    fields: [
      { key: "name", label: "Screen name", required: true },
      { key: "route", label: "Page path", required: true },
      { key: "status", label: "Status", choices: ["draft", "in_review", "reviewed"] },
      { key: "audience", label: "Intended users" },
      { key: "purpose", label: "What users need to accomplish", type: "long" },
      { key: "design_url", label: "Design link", type: "url" },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  tests: {
    table: "test_cases",
    item: "test case",
    columns: ["title", "module", "status"],
    fields: [
      { key: "title", label: "Test name", required: true },
      { key: "module", label: "Module", required: true },
      { key: "category", label: "Category", required: true },
      { key: "expected_result", label: "Expected result", type: "long" },
      {
        key: "status",
        label: "Status",
        choices: ["Pending", "Passed", "Failed", "Blocked"],
        initial: "Pending",
        required: true,
      },
      { key: "preconditions", label: "Starting conditions", type: "long" },
      { key: "procedure_text", label: "Steps to reproduce", type: "long" },
      { key: "actual_result", label: "Actual result", type: "long" },
      { key: "tester", label: "Tester" },
      { key: "env", label: "Test environment" },
      { key: "priority", label: "Priority", choices: ["P0", "P1", "P2", "P3"] },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  risks: {
    table: "project_risks",
    item: "risk",
    columns: ["title", "owner", "status"],
    fields: [
      { key: "title", label: "Risk", required: true },
      { key: "category", label: "Category", required: true },
      { key: "owner", label: "Owner" },
      { key: "status", label: "Status", choices: ["Active", "Mitigated", "Closed"] },
      { key: "description", label: "Description", type: "long" },
      {
        key: "likelihood",
        label: "Likelihood (1 rare to 5 almost certain)",
        type: "number",
        min: 1,
        max: 5,
      },
      { key: "impact", label: "Impact (1 minor to 5 severe)", type: "number", min: 1, max: 5 },
      { key: "mitigation", label: "How to reduce the risk", type: "long" },
      { key: "contingency", label: "What to do if it happens", type: "long" },
      { key: "review_date", label: "Next review", type: "date" },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  knowledge: {
    table: "knowledge_articles",
    item: "article",
    columns: ["title", "category", "owner"],
    fields: [
      { key: "title", label: "Title", required: true },
      { key: "category", label: "Category", required: true },
      { key: "owner", label: "Author" },
      { key: "content_md", label: "Content", type: "long" },
      { key: "audience", label: "Intended readers" },
      { key: "related_requirement_id", label: "Related requirement" },
    ],
  },
  team: {
    table: "team_members",
    item: "member",
    columns: ["name", "role", "email"],
    fields: [
      { key: "name", label: "Name", required: true },
      { key: "role", label: "Role", required: true },
      { key: "email", label: "Email", type: "email", required: true },
      { key: "department", label: "Department or team" },
      { key: "responsibilities", label: "Responsibilities", type: "long" },
      {
        key: "capacity_pct",
        label: "Availability for this project (%)",
        type: "number",
        min: 0,
        max: 100,
      },
    ],
  },
} satisfies Record<string, Layout & { table: string }>;

type Module = keyof typeof layouts;

export function StoredModule({ module, title }: { module: Module; title: string }) {
  const { projectId, current } = useCurrentProject();
  const load = useServerFn(getModuleRecords);
  const save = useServerFn(saveModuleRecord);
  const queryKey = ["stored-records", module, projectId ?? ""];
  const query = useQuery({
    queryKey,
    enabled: !!projectId,
    queryFn: () => load({ data: { module, project_id: projectId! } }),
  });
  const layout = layouts[module];
  const section = query.data?.sections.find((s) => s.table === layout.table);
  return (
    <>
      <PageHeader title={title} />
      <div className="w-full min-w-0 flex-1 px-4 py-5">
        {!projectId ? (
          <p>Select a project to get started.</p>
        ) : query.isPending ? (
          <RecordsLoading label={current?.name ? "Loading " + current.name : "Loading records"} />
        ) : query.error || !section ? (
          <p role="alert">{query.error?.message ?? "Records are unavailable."}</p>
        ) : (
          <MainList
            key={projectId}
            queryKey={queryKey}
            layout={layout}
            rows={section.rows as Entry[]}
            total={section.total}
            canWrite={query.data.canWrite}
            save={(values, row) =>
              save({
                data: {
                  module,
                  project_id: projectId,
                  table: layout.table,
                  id: row?.id,
                  values: Object.fromEntries(
                    Object.entries(values).map(([key, value]) => [
                      key,
                      value && ["capacity_pct", "likelihood", "impact"].includes(key)
                        ? Number(value)
                        : value || null,
                    ]),
                  ),
                },
              })
            }
          />
        )}
      </div>
    </>
  );
}
