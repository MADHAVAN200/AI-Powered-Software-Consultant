import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";

export function LoginHeader({ choosingRole = false }: { choosingRole?: boolean }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="font-display text-xl">Aristotle</span>
        </Link>
        <Link to={choosingRole ? "/" : "/login"} className="text-sm text-primary hover:underline">
          {choosingRole ? "Back to home" : "Change role"}
        </Link>
      </div>
    </header>
  );
}
