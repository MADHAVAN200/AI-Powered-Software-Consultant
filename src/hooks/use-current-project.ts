import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listProjects } from "@/lib/projects.functions";

const KEY = "aristotle.currentProjectId";
const EVENT = "aristotle:project-change";

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === KEY) notify();
  };
  window.addEventListener(EVENT, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, notify);
    window.removeEventListener("storage", onStorage);
  };
}
function selectedId() {
  return window.localStorage.getItem(KEY);
}
function selectProject(next: string) {
  if (next === selectedId()) return;
  window.localStorage.setItem(KEY, next);
  window.dispatchEvent(new Event(EVENT));
}

export function useCurrentProject() {
  const fetchProjects = useServerFn(listProjects);
  const { data: projects = [], isLoading } = useQuery<Array<{ id: string; name: string }>>({
    queryKey: ["projects"],
    queryFn: () => fetchProjects(),
  });
  const stored = useSyncExternalStore(subscribe, selectedId, () => null);
  const current = projects.find((p) => p.id === stored) ?? projects[0] ?? null;
  return {
    projects,
    current,
    projectId: current?.id ?? null,
    setProjectId: selectProject,
    isLoading,
  };
}
