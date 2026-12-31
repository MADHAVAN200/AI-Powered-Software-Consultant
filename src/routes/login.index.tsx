import { LoginHeader } from "@/components/login-header";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { ROLES } from "@/lib/roles";

export const Route = createFileRoute("/login/")({
  head: () => ({ meta: [{ title: "Choose your role - Aristotle" }] }),
  component: LoginPicker,
});

function LoginPicker() {
  return (
    <>
      <LoginHeader choosingRole />
      <main className="mx-auto max-w-5xl px-6 py-16">
        <h1 className="font-display text-3xl">Choose your role</h1>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((role) => (
            <Link
              key={role.id}
              to="/login/$role"
              params={{ role: role.id }}
              className="overflow-hidden rounded-xl border bg-card transition hover:border-primary hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="p-5">
                <div className="flex items-center justify-between gap-2 font-medium">
                  {role.title}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{role.tagline}</p>
              </div>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
