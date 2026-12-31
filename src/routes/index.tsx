import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Sparkles, FileText, BookOpen, Boxes, GitBranch, Palette, Database, Plug,
  TestTubes, AlertTriangle, Library, MessageSquare, Users, ArrowRight,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Aristotle — AI-powered SDLC platform for software teams" },
      { name: "description", content: "Generate SRS, review architecture, audit repos, design APIs, analyze UX, and manage risk — AI modules across the entire software lifecycle." },
    ],
  }),
  component: Landing,
});

const features = [
  { icon: FileText, title: "Requirements", desc: "Turn a brief into user stories, set priorities and define what counts as done." },
  { icon: BookOpen, title: "Documentation", desc: "Draft specifications from project records and keep design notes alongside them." },
  { icon: Boxes, title: "Architecture", desc: "Map how components fit together and record the trade-offs behind each design decision." },
  { icon: GitBranch, title: "Repository", desc: "Import GitHub pull requests and review changes in the context of your project." },
  { icon: Palette, title: "UI / UX", desc: "Document screens, user flows and accessibility considerations for each interaction." },
  { icon: Database, title: "Database", desc: "Describe tables, fields and relationships so the team can follow how data is stored." },
  { icon: Plug, title: "API", desc: "Define endpoints with request parameters, expected responses and error cases." },
  { icon: TestTubes, title: "Test Cases", desc: "Write reproducible test steps and compare actual results with expected outcomes." },
  { icon: AlertTriangle, title: "Risk Analysis", desc: "Assess likelihood and impact, assign owners and record mitigation plans." },
  { icon: Library, title: "Knowledge Base", desc: "Keep project decisions, reference material and lessons learned in one place." },
  { icon: MessageSquare, title: "Assistant", desc: "Ask questions about saved records and explore connections across the project." },
  { icon: Users, title: "Team", desc: "See who works on the project and manage each member’s role and access." },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="font-display text-xl">Aristotle</span>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/login">
            <Button size="sm">Open workspace</Button>
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-24">
        <div className="mx-auto max-w-5xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border bg-surface px-3 py-1 text-xs text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-success" /> Local SQLite workspace · optional AI assistance
          </span>
          <h1 className="mt-6 font-display text-5xl leading-[1.05] text-foreground sm:text-6xl">
            The AI architect, reviewer and QA<br />for your entire SDLC.
          </h1>
          <p className="mx-auto mt-5 max-w-3xl text-[15px] leading-7 text-muted-foreground">
            Manage project records, generate draft specifications, and ask questions about saved artifacts.
            GitHub and Jira imports are read-only.
            AI advice and heuristic checks require human review.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Link to="/login">
              <Button size="lg" className="gap-2">Open your workspace <ArrowRight className="h-4 w-4" /></Button>
            </Link>
            <a href="#features"><Button size="lg" variant="outline">See what it does</Button></a>
          </div>
        </div>
      </section>

      <section id="features" aria-labelledby="modules-heading" className="border-t bg-surface">
        <div className="mx-auto max-w-6xl px-6 py-14 md:py-20">
          <h2 id="modules-heading" className="font-display text-3xl tracking-tight sm:text-4xl">
            Workspace modules
          </h2>
          <p className="mt-3 text-base leading-7 text-muted-foreground">
            Follow a project from its first requirements through design, development and testing.
          </p>
          <div className="mt-8 grid gap-4 md:grid-cols-2 md:gap-5">
            {features.map(({ icon: Icon, title, desc }) => (
              <article key={title} className="flex items-start gap-4 rounded-xl border bg-card p-5 sm:p-6">
                <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                  <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-lg font-semibold leading-6 tracking-tight">{title}</h3>
                  <p className="mt-2 text-[15px] leading-6 text-muted-foreground">{desc}</p>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-8 border-t pt-5 text-sm leading-6 text-muted-foreground">
            <strong className="font-medium text-foreground">On the roadmap</strong>
            {" · "}Security audits, performance monitoring and CI/CD reviews.
          </p>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-8 text-sm text-muted-foreground">
          <div>© {new Date().getFullYear()} Aristotle</div>
          <div>Built for software teams.</div>
        </div>
      </footer>
    </div>
  );
}
