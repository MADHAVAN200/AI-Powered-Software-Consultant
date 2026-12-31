import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { recoverAccount } from "@/lib/accounts.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { clearSession } from "@/lib/roles";
export const Route = createFileRoute("/recover")({ component: Recovery });
function Recovery() {
  const [mfaCode, setMfaCode] = useState("");
  const recover = useServerFn(recoverAccount);
  const [token, setToken] = useState(""),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  return (
    <main className="mx-auto max-w-lg space-y-5 p-8">
      <h1 className="text-2xl font-semibold">Set your password</h1>
      <p>
        Ask your workspace administrator for an invitation or recovery token. It expires after 30
        minutes and works once.
      </p>
      {!done && (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (password !== confirmation) {
              setMessage("Passwords do not match");
              return;
            }
            setBusy(true);
            try {
              await recover({ data: { token, password, mfa_code: mfaCode || undefined } });
              clearSession();
              setToken("");
              setPassword("");
              setConfirmation("");
              setDone(true);
              setMessage("Password saved. Sign in with your account and role.");
            } catch (error) {
              setMessage(error instanceof Error ? error.message : "Recovery failed");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block">
            Recovery token
            <Input
              required
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value.trim())}
            />
          </label>
          <label className="block">
            New password (at least 15 characters)
            <Input
              required
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={256}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="block">
            Confirm password
            <Input
              required
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </label>
          <label className="block">
            Authenticator or backup code (if enabled)
            <Input
              autoComplete="one-time-code"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.trim())}
            />
          </label>
          <Button disabled={busy}>Save password</Button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      <Link to="/login" className="underline">
        Sign in
      </Link>
    </main>
  );
}
