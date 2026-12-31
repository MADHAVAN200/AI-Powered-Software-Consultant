import { RecordsLoading } from "@/components/record-panel";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MainList, type Layout, type Entry } from "@/components/main-list";
import { useCurrentProject } from "@/hooks/use-current-project";
import { getSession } from "@/lib/roles";
import {
  getDocumentationWorkspace,
  upsertDocument,
  deleteDocument,
} from "@/lib/documentation.functions";
import { PageHeader } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/modules/documentation")({
  component: Documentation,
});
const categories = [
  "business",
  "technical",
  "architecture",
  "api",
  "database",
  "user",
  "ai",
  "testing",
  "deployment",
  "operations",
  "compliance",
] as const;
const statuses = ["draft", "in_review", "approved", "needs_update", "archived"] as const;
const layout: Layout = {
  item: "document",
  columns: ["title", "category", "status"],
  fields: [
    { key: "title", label: "Title", required: true, limit: 300 },
    {
      key: "category",
      label: "Category",
      choices: [...categories],
      required: true,
      initial: "technical",
    },
    { key: "status", label: "Status", choices: [...statuses], required: true, initial: "draft" },
    {
      key: "doc_type",
      label: "Document type",
      limit: 80,
      hint: "For example, proposal, policy or operating guide.",
    },
    { key: "responsible", label: "Document owner", limit: 160 },
    { key: "audience", label: "Intended readers", limit: 300 },
    { key: "summary", label: "Purpose and scope", type: "long", limit: 2000 },
    { key: "related_requirement_id", label: "Related requirement" },
    { key: "content_md", label: "Content", type: "long", limit: 200000 },
  ],
};
function Documentation() {
  const { projectId, current } = useCurrentProject();
  const load = useServerFn(getDocumentationWorkspace),
    save = useServerFn(upsertDocument),
    remove = useServerFn(deleteDocument);
  const queryKey = ["documentation", projectId ?? ""];
  const query = useQuery({
    queryKey,
    enabled: !!projectId,
    retry: false,
    queryFn: () => load({ data: { project_id: projectId! } }),
  });
  const editable = ["project_manager", "business_analyst", "developer", "designer"].includes(
    getSession()?.roleId ?? "",
  );
  return (
    <>
      <PageHeader title="Documentation" />
      <div className="w-full min-w-0 flex-1 px-4 py-5">
        {!projectId ? (
          <p>Select a project to get started.</p>
        ) : query.isPending ? (
          <RecordsLoading label={current?.name ? "Loading " + current.name : "Loading records"} />
        ) : query.error ? (
          <div role="alert">
            {query.error.message}{" "}
            <button className="underline" onClick={() => query.refetch()}>
              Retry
            </button>
          </div>
        ) : (
          <MainList
            key={projectId}
            queryKey={queryKey}
            layout={layout}
            rows={query.data.documents as Entry[]}
            canWrite={editable}
            save={(values, row) => {
              const category = categories.find((c) => c === values.category);
              if (!category) throw new Error("Choose a document category");
              return save({
                data: {
                  project_id: projectId,
                  id: row?.id,
                  title: values.title,
                  category,
                  doc_type: values.doc_type || "document",
                  responsible: values.responsible || null,
                  audience: values.audience || null,
                  summary: values.summary || null,
                  related_requirement_id: values.related_requirement_id || null,
                  content_md: values.content_md,
                  status: statuses.find((s) => s === values.status),
                },
              });
            }}
            remove={(id) => remove({ data: { id } })}
          />
        )}
      </div>
    </>
  );
}
