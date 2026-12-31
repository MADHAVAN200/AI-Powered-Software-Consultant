import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getProject } from "@/lib/projects.functions";
import { recomputeQualityScores } from "@/lib/ai.functions";
import { useCurrentProject } from "@/hooks/use-current-project";

import { PageHeader } from "@/routes/_authenticated/route";
import { EmptyState } from "@/components/ui-blocks";
import { Button } from "@/components/ui/button";
import { RadarChart, PolarGrid, PolarAngleAxis, Radar, ResponsiveContainer } from "recharts";
import { Gauge, RefreshCw } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/modules/quality")({ component: Quality });

const DIMS = ["requirements","architecture","documentation","security","ui","database","apis","testing","maintainability"] as const;

function Quality() {
  const { projectId } = useCurrentProject();
  const getFn = useServerFn(getProject);
  const recompute = useServerFn(recomputeQualityScores);
  const qc = useQueryClient();

  const { data, isPending, error } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getFn({ data: { id: projectId! } }),
    enabled: !!projectId,
  });

  const m = useMutation({
    mutationFn: () => recompute({ data: { project_id: projectId! } }),
    onError: (error) => toast.error(error.message),
    onSuccess: () => { toast.success("Scores recomputed"); qc.invalidateQueries({ queryKey: ["project", projectId] }); },
  });

  const s = data?.scores;
  const measured = DIMS.map(k => s?.[k]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const overall = measured.length ? Math.round(measured.reduce((sum, value) => sum + value, 0) / measured.length) : null;
  const chartData = DIMS.filter(k => s?.[k] != null).map(k => ({ dim: k[0].toUpperCase() + k.slice(1), score: s?.[k] }));

  return (
    <>
      <PageHeader
        title="SDLC Quality Score"
        action={
          <Button size="sm" variant="outline" onClick={() => m.mutate()} disabled={!projectId || m.isPending}>
            <RefreshCw className="mr-2 h-4 w-4" /> Recompute
          </Button>
        }
      />
      <div className="w-full flex-1 px-4 py-6">
        {!projectId ? (
          <EmptyState icon={Gauge} title="Select a project" description="Pick a project to see its quality profile." />
        ) : error ? (
          <EmptyState icon={Gauge} title="Unable to load scores" description={error.message} />
        ) : isPending ? (
          <p>Loading scores...</p>
        ) : !measured.length ? (
          <EmptyState icon={Gauge} title="Not assessed" description="Generate reviews before computing quality scores. Missing evidence is not a zero score." />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
            <div className="rounded-xl border bg-card p-6 text-center">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Average of assessed dimensions</div>
              <div className="mt-2 font-display text-6xl">{overall}</div>
              <div className="text-xs text-muted-foreground">/ 100</div>
              <div className="mt-6 space-y-1.5 text-left text-sm">
                {DIMS.map((k) => (
                  <div key={k} className="flex items-center justify-between">
                    <span className="capitalize text-muted-foreground">{k}</span>
                    <span className="font-mono">{s?.[k] ?? "Not assessed"}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-6">
              <div style={{ width: "100%", height: 400 }}>
                <ResponsiveContainer>
                  <RadarChart data={chartData}>
                    <PolarGrid stroke="var(--color-border)" />
                    <PolarAngleAxis dataKey="dim" tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} />
                    <Radar dataKey="score" stroke="var(--color-accent)" fill="var(--color-accent)" fillOpacity={0.2} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Scores are computed as the average of AI-generated scores across all artifacts of the relevant kind. Missing dimensions are excluded, not counted as zero. These are AI assessments, not measured compliance.
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
