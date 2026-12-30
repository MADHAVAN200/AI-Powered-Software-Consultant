
export type RoleId =
  | "project_manager"
  | "business_analyst"
  | "developer"
  | "qa_engineer"
  | "designer"
  | "client";

export type RoleDef = {
  id: RoleId;
  title: string;
  tagline: string;
  description: string;
  accent: string; // tailwind color class for the card accent bar
  /** Route paths this role may access. "*" = everything under /_authenticated */
  allowed: string[] | "*";
};

export const ROLES: RoleDef[] = [
  {
    id: "project_manager",
    title: "Project Manager",
    tagline: "Full access · orchestrates the SDLC",
    description:
      "Owns delivery. Sees every module — requirements, architecture, reviews, quality scores, team and risks.",
    accent: "bg-violet-500",
    allowed: "*",
  },
  {
    id: "business_analyst",
    title: "Business Analyst",
    tagline: "Requirements · docs · knowledge",
    description:
      "Shapes what to build. Access to requirements, documentation, knowledge base and the assistant.",
    accent: "bg-sky-500",
    allowed: [
      "/dashboard",
      "/projects",
      "/modules/requirements",
      "/modules/documentation",
      "/modules/knowledge",
      "/modules/assistant",
    ],
  },
  {
    id: "developer",
    title: "Developer / Architect",
    tagline: "Architecture · repo · DB · API",
    description:
      "Builds the system. Reviews architecture, repository, database schema, API surface and technical docs.",
    accent: "bg-emerald-500",
    allowed: [
      "/dashboard",
      "/projects",
      "/modules/architecture",
      "/modules/repository",
      "/modules/database",
      "/modules/api",
      "/modules/documentation",
      "/modules/assistant",
    ],
  },
  {
    id: "qa_engineer",
    title: "QA Engineer",
    tagline: "Tests · quality · risks · security",
    description:
      "Guards quality. Access to test cases, quality scores, risk analysis and security review.",
    accent: "bg-amber-500",
    allowed: [
      "/dashboard",
      "/projects",
      "/modules/tests",
      "/modules/quality",
      "/modules/risks",
      "/modules/security",
      "/modules/assistant",
    ],
  },
  {
    id: "designer",
    title: "UI / UX Designer",
    tagline: "UI · UX · docs",
    description:
      "Owns the experience. Access to UI/UX review, documentation and the design assistant.",
    accent: "bg-pink-500",
    allowed: [
      "/dashboard",
      "/projects",
      "/modules/uiux",
      "/modules/documentation",
      "/modules/assistant",
    ],
  },
  {
    id: "client",
    title: "Client / Stakeholder",
    tagline: "Read-only overview",
    description:
      "Watches progress. Sees dashboard, project overview, documentation and quality score only.",
    accent: "bg-slate-500",
    allowed: [
      "/dashboard",
      "/projects",
      "/modules/documentation",
      "/modules/quality",
      "/modules/assistant",
    ],
  },
];

export const getRole = (id: string): RoleDef | undefined =>
  ROLES.find((r) => r.id === id);

export type Session = { roleId: RoleId; username: string; userId: string; expires_at: string; mfa_required?: boolean; full_name?: string };
// Display state only. Authority and the session credential remain on the server.
let profile: Session | null = null;
export const getSession = () => profile;
export const setSession = (s: Session) => {
  profile = s;
  if (typeof window !== 'undefined') window.localStorage.removeItem('aristotle.session');
};
export const clearSession = () => {
  profile = null;
  if (typeof window !== 'undefined') window.localStorage.removeItem('aristotle.session');
};

export const canAccess = (role: RoleDef, path: string): boolean => {
  if (path === "/account") return true;
  if (role.allowed === "*") return true;
  return role.allowed.some((p) => path === p || path.startsWith(p + "/"));
};
