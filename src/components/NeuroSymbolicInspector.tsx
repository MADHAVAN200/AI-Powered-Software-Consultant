import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCurrentProject } from "@/hooks/use-current-project";
import { runNeuroSymbolicPipeline, getPipelineHistory } from "@/lib/modules.functions";
import { Button } from "@/components/ui/button";

export function NeuroSymbolicInspector({
  defaultDomain = "architecture",
  className = "",
}: {
  defaultDomain?: string;
  className?: string;
}) {
  const { projectId } = useCurrentProject();
  const [domain, setDomain] = useState(defaultDomain);
  const run = useServerFn(runNeuroSymbolicPipeline);
  const history = useServerFn(getPipelineHistory);
  const qc = useQueryClient();
  const queryKey = ["constraint-history", projectId];
  const saved = useQuery({
    queryKey,
    queryFn: () => history({ data: { project_id: projectId! } }),
    enabled: !!projectId,
  });
  const mutation = useMutation({
    mutationFn: () => run({ data: { project_id: projectId!, domain, input: {} } }),
    onSuccess: () => qc.invalidateQueries({ queryKey }),
  });
  const latest = saved.data?.runs?.[0]?.content;
  return (
    <section className={`rounded-xl border p-5 space-y-4 ${className}`}>
      <h2 className="font-semibold">Saved-record constraint review</h2>
      <p className="text-sm text-muted-foreground">
        Checks the project's stored records using heuristic rules. This does not execute tests, scan
        external apps, or certify security or compliance.
      </p>
      <select
        aria-label="Review domain"
        className="rounded border bg-background p-2"
        value={domain}
        onChange={(e) => setDomain(e.target.value)}
      >
        {["architecture", "database", "api", "tests", "team", "risks"].map((value) => (
          <option key={value}>{value}</option>
        ))}
      </select>
      <Button
        className="ml-3"
        disabled={!projectId || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? "Reviewing…" : "Review saved records"}
      </Button>
      {(mutation.error || saved.error) && (
        <p role="alert" className="text-destructive">
          {(mutation.error || saved.error)?.message}
        </p>
      )}
      {saved.isLoading ? (
        <p>Loading reviews…</p>
      ) : latest ? (
        <>
          <p>{latest.notice}</p>
          <p>
            Records reviewed: {latest.recordCount} · {latest.createdAt}
          </p>
          {latest.findings ? (
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap text-xs">
              {JSON.stringify(latest.findings, null, 2)}
            </pre>
          ) : (
            <p>No records available for this review.</p>
          )}
        </>
      ) : (
        <p>No saved reviews yet.</p>
      )}
    </section>
  );
}
