import { useServerFn } from "@tanstack/react-start";
import { loginAccount } from "@/lib/auth.functions";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getRole, setSession } from "@/lib/roles";
import { LoginHeader } from "@/components/login-header";

export const Route = createFileRoute("/login/$role")({
  beforeLoad: ({ params }) => {
    if (!getRole(params.role)) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Sign in - Aristotle" }] }),
  component: Login,
});

function Login() {
  const { role } = Route.useParams();
  return <LoginForm key={role} role={role} />;
}

function LoginForm({ role }: { role: string }) {
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [verify, setVerify] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const authenticate = useServerFn(loginAccount);
  const [pending, setPending] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await authenticate({
        data: { role, email: username.trim(), password, mfa_code: mfaCode || undefined },
      });
      if ("verify" in result) {
        if (verify) setError("Invalid or previously used verification code.");
        setMfaCode("");
        setVerify(true);
        return;
      }
      setSession(result);
      nav({ to: "/dashboard" });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Sign in failed");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <LoginHeader />

      <main className="mx-auto grid max-w-md px-6 py-16">
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="h-1 bg-primary" />
          <div className="p-7">
            <h1 className="font-display text-2xl">
              {verify ? "Verify your sign-in" : "Sign in as " + getRole(role)!.title}
            </h1>
            <form onSubmit={submit} className="mt-6 space-y-4">
              {!verify ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="u">Login ID</Label>
                    <Input
                      required
                      type="email"
                      id="u"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p">Password</Label>
                    <Input
                      required
                      id="p"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                  </div>
                </>
              ) : (
                <>
                  <Label htmlFor="mfa">Authenticator or backup code</Label>
                  <Input
                    required
                    autoFocus
                    id="mfa"
                    autoComplete="one-time-code"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.trim())}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setVerify(false);
                      setMfaCode("");
                      setPassword("");
                      setError(null);
                    }}
                  >
                    Back to login
                  </Button>
                </>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={pending} className="w-full">
                {verify ? "Verify" : "Continue to workspace"}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Use the account created by your workspace administrator.
              </p>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
