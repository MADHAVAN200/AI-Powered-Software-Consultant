import { RecordsLoading } from "@/components/record-panel";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MainList, type Layout } from "@/components/main-list";
import { useCurrentProject } from "@/hooks/use-current-project";
import { getSession } from "@/lib/roles";
import {
  getRequirementsWorkspace,
  upsertRequirement,
  deleteRequirement,
} from "@/lib/requirements.functions";
import { PageHeader } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/modules/requirements")({
  component: Requirements,
});

const priorities = ["critical", "high", "medium", "low"] as const;
const statuses = ["draft", "review", "approved", "rejected", "implemented"] as const;
const layout: Layout = {
  item: "requirement",
  provider: "jira",
  columns: ["title", "priority", "status"],
  fields: [
    { key: "title", label: "Title", required: true, limit: 300 },
    { key: "description", label: "Business need and expected outcome", type: "long", limit: 6000 },
    { key: "module", label: "Product area", limit: 200 },
    {
      key: "category",
      label: "Requirement type",
      choices: ["business", "functional", "non_functional"],
      initial: "functional",
      required: true,
    },
    { key: "business_rule", label: "Business rules and exceptions", type: "long", limit: 2000 },
    {
      key: "validation",
      label: "Acceptance criteria",
      type: "long",
      limit: 2000,
      hint: "What must happen for this requirement to be accepted?",
    },
    {
      key: "priority",
      label: "Priority",
      choices: [...priorities],
      required: true,
      initial: "medium",
    },
    { key: "status", label: "Status", choices: [...statuses], required: true, initial: "draft" },
  ],
};
function Requirements() {
  const { projectId, current } = useCurrentProject();
  const load = useServerFn(getRequirementsWorkspace),
    save = useServerFn(upsertRequirement),
    remove = useServerFn(deleteRequirement);
  const queryKey = ["requirements", projectId ?? ""];
  const query = useQuery({
    queryKey,
    enabled: !!projectId,
    queryFn: () => load({ data: { project_id: projectId! } }),
  });
  const editable = ["project_manager", "business_analyst"].includes(getSession()?.roleId ?? "");
  return (
    <>
      <PageHeader title="Requirements" />
      <div className="w-full min-w-0 flex-1 px-4 py-5">
        {!projectId ? (
          <p>Select a project to get started.</p>
        ) : query.isPending ? (
          <RecordsLoading label={current?.name ? "Loading " + current.name : "Loading records"} />
        ) : query.error ? (
          <p role="alert">{query.error.message}</p>
        ) : (
          <MainList
            key={projectId}
            queryKey={queryKey}
            layout={layout}
            rows={query.data.requirements}
            canWrite={editable}
            save={(values, row) =>
              save({
                data: {
                  project_id: projectId,
                  id: row?.id,
                  title: values.title,
                  description: values.description,
                  module: values.module || null,
                  business_rule: values.business_rule || null,
                  validation: values.validation || null,
                  category: (["functional", "business", "non_functional"] as const).find(
                    (c) => c === values.category,
                  ),
                  priority: priorities.find((p) => p === values.priority),
                  status: statuses.find((s) => s === values.status),
                },
              })
            }
            remove={(id) => remove({ data: { id } })}
          />
        )}
      </div>
    </>
  );
}
