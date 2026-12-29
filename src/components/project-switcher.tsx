import { useCurrentProject } from "@/hooks/use-current-project";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FolderPlus } from "lucide-react";

export function ProjectSwitcher() {
  const { projects, projectId, setProjectId, isLoading } = useCurrentProject();
  const path = useLocation({ select: (l) => l.pathname });
  const navigate = useNavigate();
  const overviewId = path.startsWith("/projects/") ? path.split("/")[2] : null;
  function switchTo(next: string) {
    if (path.startsWith("/modules/")) {
      setProjectId(next);
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      void navigate({ to: "/projects/$projectId", params: { projectId: next } });
    }
  }
  if (isLoading)
    return (
      <span role="status" className="text-sm text-muted-foreground">
        Loading projects…
      </span>
    );

  if (projects.length === 0) {
    return (
      <Link to="/dashboard">
        <Button size="sm" variant="outline" className="gap-2">
          <FolderPlus className="h-4 w-4" /> Create your first project
        </Button>
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">Project</span>
      <Select
        value={overviewId ?? (path.startsWith("/modules/") ? projectId : undefined) ?? ""}
        onValueChange={switchTo}
      >
        <SelectTrigger aria-label="Switch project" className="h-8 w-56 max-w-[28vw] text-sm">
          <SelectValue placeholder="Select project" />
        </SelectTrigger>
        <SelectContent>
          {projects.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
