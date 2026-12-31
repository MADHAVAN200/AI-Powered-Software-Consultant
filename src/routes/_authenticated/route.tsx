import { createFileRoute, Outlet, Link, useLocation, useNavigate, useRouterState, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { logoutAccount, currentAccount } from '@/lib/auth.functions';
import { ThemeToggle } from "@/components/theme-toggle";
import { getSession, setSession, getRole, clearSession, canAccess, type Session } from "@/lib/roles";
import { useCurrentProject } from "@/hooks/use-current-project";
import { RecordsLoading } from "@/components/record-panel";
import { ProjectSwitcher } from "@/components/project-switcher";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard, FileText, BookOpen, Boxes, GitBranch,
  Palette, Database, Plug, TestTubes, AlertTriangle,
  Library, MessageSquare, Users, Sparkles, ChevronRight, LogOut,
} from "lucide-react";
import type { ComponentType } from "react";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const session = await currentAccount();
    if (!session) throw redirect({ to: "/login" });
    setSession(session);
    if(session.mfa_required && location.pathname!=="/account") throw redirect({to:"/account"});
    const role = getRole(session.roleId);
    if (!role) {
      clearSession();
      throw redirect({ to: "/login" });
    }
    if (!canAccess(role, location.pathname)) {
      throw redirect({ to: "/dashboard" });
    }
    const user = (await db.auth.getUser()).data.user;
    if (!user) throw redirect({ to: "/login" });
    return { user, session, role };
  },
  component: AppShell,
});

const NAV: { label: string; to: string; icon: ComponentType<{ className?: string }> }[] = [{ label: "Account and security", to: "/account", icon: Users }];

const MODULES: { label: string; to: string; icon: ComponentType<{ className?: string }> }[] = [
  { label: "Requirements", to: "/modules/requirements", icon: FileText },
  { label: "Documentation", to: "/modules/documentation", icon: BookOpen },
  { label: "Architecture", to: "/modules/architecture", icon: Boxes },
  { label: "Repository", to: "/modules/repository", icon: GitBranch },
  { label: "UI / UX", to: "/modules/uiux", icon: Palette },
  { label: "Database", to: "/modules/database", icon: Database },
  { label: "API", to: "/modules/api", icon: Plug },
  { label: "Test Cases", to: "/modules/tests", icon: TestTubes },
  { label: "Risk Analysis", to: "/modules/risks", icon: AlertTriangle },
  { label: "Knowledge Base", to: "/modules/knowledge", icon: Library },
  { label: "Assistant", to: "/modules/assistant", icon: MessageSquare },
  { label: "Team", to: "/modules/team", icon: Users },
];

function AppShell() {
  const loc = useLocation();
  const nav = useNavigate();
  const logout = useServerFn(logoutAccount);

  const qc = useQueryClient();
  const [session, setLocalSession] = useState<Session | null>(null);
  const { current,projects } = useCurrentProject();
  const renderedPath=useRouterState({select:state=>state.matches.at(-1)?.pathname});
  const switchingOverview=loc.pathname.startsWith("/projects/") && renderedPath?.replace(/\/$/,"")!==loc.pathname.replace(/\/$/,"");
  const currentProject=loc.pathname.startsWith("/projects/")?projects.find(p=>p.id===loc.pathname.split("/")[2]):current;
  const fetching = useIsFetching({predicate:query=>!!currentProject && query.queryKey.includes(currentProject.id)});

  useEffect(() => {
    setLocalSession(getSession());
  }, []);

  const role = session ? getRole(session.roleId) : null;

  const isActive = (to: string) => loc.pathname === to || loc.pathname.startsWith(to + "/");

  const visibleNav = useMemo(
    () => (role ? NAV.filter((n) => canAccess(role, n.to)) : []),
    [role],
  );
  const visibleModules = useMemo(
    () => (role ? MODULES.filter((n) => canAccess(role, n.to)) : []),
    [role],
  );
  const activeModule = useMemo(
    () => visibleModules.find((m) => isActive(m.to)),
    [visibleModules, isActive],
  );

  // A project is "in context" when the user is inside a project detail page
  // or any module page. Modules always operate against the currently selected
  // project (persisted via useCurrentProject).
  const inProjectContext =
    loc.pathname.startsWith("/projects/") || loc.pathname.startsWith("/modules/");
  const showModules = inProjectContext && !!currentProject;

  const handleLogout = async () => {
    try { await logout(); } finally {
      clearSession();
      qc.clear();
      nav({ to: "/login" });
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="flex h-14 items-center gap-6 px-6">
          <div className="flex items-center gap-2.5">
            <Link to="/dashboard" className="flex items-center gap-2 shrink-0">
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-primary-foreground">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <span className="font-display text-base font-semibold">Aristotle</span>
            </Link>
          </div>
          <nav className="flex items-center gap-1 text-[13px]">
            {visibleNav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className={`rounded-md px-2.5 py-1.5 transition-colors ${
                  isActive(n.to)
                    ? "bg-secondary font-medium text-foreground"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-2">

              <ThemeToggle />
              <ProjectSwitcher />
              <div className="hidden items-center gap-2 rounded-md border px-2 py-1 sm:flex">
                <div className="grid h-6 w-6 place-items-center rounded-full bg-secondary text-[10px] font-medium">
                  {role?.title.charAt(0) ?? "?"}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium leading-tight">{role?.title ?? "Guest"}</div>
                  <div className="truncate text-[10px] leading-tight text-muted-foreground">{session?.username}</div>
                </div>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={handleLogout}>
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </Button>
            </div>
          </div>
        </div>
      </header>

      {showModules && visibleModules.length > 0 ? (
        <div className="flex flex-1">
          <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-64 shrink-0 flex-col overflow-hidden border-r bg-sidebar md:flex">
            <nav className="flex-1 overflow-y-auto px-2 py-3 text-[13px]">
              <Link
                to="/projects/$projectId"
                params={{ projectId: currentProject.id }}
                className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 transition-colors ${
                  loc.pathname === `/projects/${currentProject.id}`
                    ? "bg-sidebar-active font-medium text-sidebar-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-hover"
                }`}
              >
                <LayoutDashboard className="h-4 w-4 opacity-70" /> Overview
              </Link>
              <div className="mt-4 px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                AI Modules
              </div>
              <div className="space-y-0.5">
                {visibleModules.map((n) => (
                  <Link
                    key={n.to}
                    to={n.to}
                    className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 transition-colors ${
                      isActive(n.to)
                        ? "bg-sidebar-active font-medium text-sidebar-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-hover"
                    }`}
                  >
                    <n.icon className="h-4 w-4 opacity-70" /> {n.label}
                  </Link>
                ))}
              </div>
            </nav>
          </aside>
          <main key={currentProject.id} className="relative flex min-w-0 flex-1 flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
            <span className="sr-only" role="status" aria-live="polite">{switchingOverview||fetching?"Loading ":"Viewing "}{currentProject.name}</span>
            {fetching>0&&<div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-primary/60 motion-safe:animate-pulse"/>}
            {switchingOverview ? <div className="p-5"><RecordsLoading label={"Loading "+currentProject.name}/></div> : <Outlet />}
          </main>

        </div>
      ) : (
        <main className="flex flex-1 flex-col">
          <Outlet />
        </main>
      )}
    </div>
  );
}




export type BreadcrumbItem = {
  label: string;
  to?: string;
  params?: Record<string, string>;
};

export function PageHeader({
  title,
  description,
  action,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
}) {
  const loc = useLocation();
  const { current } = useCurrentProject();

  let crumbs: BreadcrumbItem[] = [];

  if (breadcrumbs) {
    crumbs = breadcrumbs;
  } else if (loc.pathname === "/dashboard" || loc.pathname === "/") {
    crumbs = [];
  } else if (loc.pathname.startsWith("/projects/")) {
    crumbs = [{ label: "Dashboard", to: "/dashboard" }];
  } else if (loc.pathname.startsWith("/modules/")) {
    crumbs = [{ label: "Dashboard", to: "/dashboard" }];
    if (current) {
      crumbs.push({
        label: current.name,
        to: "/projects/$projectId",
        params: { projectId: current.id },
      });
    }
  } else {
    crumbs = [{ label: "Dashboard", to: "/dashboard" }];
  }

  return (
    <header className="border-b bg-background/95 backdrop-blur">
      <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
          {crumbs.map((crumb, idx) => (
            <div key={idx} className="hidden min-w-0 items-center gap-2 sm:flex">
              {crumb.to ? (
                <Link
                  to={crumb.to}
                  params={crumb.params}
                  className="text-muted-foreground hover:text-foreground transition-colors max-w-[260px] truncate"
                  title={crumb.label}
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-muted-foreground max-w-[260px] truncate" title={crumb.label}>
                  {crumb.label}
                </span>
              )}
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
            </div>
          ))}
          <h1 className="font-display font-semibold text-foreground text-sm sm:text-base leading-none truncate">
            {title}
          </h1>
        </div>
        {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
      </div>
    </header>
  );
}
