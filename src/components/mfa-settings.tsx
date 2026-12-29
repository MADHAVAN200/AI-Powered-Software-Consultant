import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { mfaStatus, manageMfa } from "@/lib/mfa.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function MfaSettings() {
  const status = useServerFn(mfaStatus),
    manage = useServerFn(manageMfa);
  const { data, error } = useQuery({ queryKey: ["mfa"], queryFn: () => status(), retry: false });
  const [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [secret, setSecret] = useState(""),
    [codes, setCodes] = useState<string[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  async function act(action: "setup" | "confirm" | "disable") {
    setBusy(true);
    setMessage("");
    try {
      const result = await manage({
        data:
          action === "setup"
            ? { action, password }
            : action === "confirm"
              ? { action, code }
              : { action, password, code },
      });
      setPassword("");
      setCode("");
      if (result.secret) setSecret(result.secret);
      if (action !== "setup") {
        setSecret("");
        setCodes(result.backup_codes || []);
        setDone(true);
        setMessage("Saved. All sessions are now signed out.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "MFA change failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="max-w-xl space-y-3 rounded border p-4">
      <h2 className="font-semibold">Authenticator-app MFA</h2>
      <p>
        {data?.enabled
          ? "Enabled"
          : data?.required
            ? "Enrollment is required before project access."
            : "Optional second factor for your local account."}
      </p>
      {error && <p role="alert">{error.message}</p>}
      {!done && (
        <>
          {!secret && (
            <label className="block">
              Current password
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {secret && (
            <>
              <p>
                In your authenticator app, manually add this setup key using time-based codes
                (SHA-1, 6 digits, 30 seconds). Confirm within 10 minutes. Keep the key private.
              </p>
              <Input aria-label="Authenticator setup key" readOnly value={secret} />
            </>
          )}
          {(secret || data?.enabled) && (
            <label className="block">
              {secret ? "Authenticator code" : "Authenticator or backup code"}
              <Input
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
              />
            </label>
          )}
          {!data?.enabled && !secret && (
            <Button disabled={busy || !password || !data} onClick={() => void act("setup")}>
              Set up authenticator
            </Button>
          )}
          {secret && (
            <Button disabled={busy || !/^\d{6}$/.test(code)} onClick={() => void act("confirm")}>
              Confirm and enable MFA
            </Button>
          )}
          {data?.enabled && !data.required && (
            <Button
              variant="outline"
              disabled={busy || !password || !code}
              onClick={() => void act("disable")}
            >
              Disable MFA and sign out
            </Button>
          )}
          {data?.enabled && (
            <p className="text-sm">Unused backup codes: {data.backup_codes_remaining}</p>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {codes.length > 0 && (
        <>
          <p>
            Save these one-use backup codes in your password manager. They will not be displayed
            again. Each replaces an authenticator code at sign-in or recovery.
          </p>
          <pre className="overflow-auto rounded border p-3">{codes.join("\n")}</pre>
          <Button variant="outline" onClick={() => setCodes([])}>
            I have saved the codes
          </Button>
        </>
      )}
      {done && (
        <Link to="/login" className="block underline">
          Sign in again (use a new authenticator code)
        </Link>
      )}
    </section>
  );
}
