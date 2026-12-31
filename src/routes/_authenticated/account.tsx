import { PageHeader } from "./route";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listAccounts, manageAccount, changePassword } from "@/lib/accounts.functions";
import { getSession, clearSession, ROLES } from "@/lib/roles";
import { useCurrentProject } from "@/hooks/use-current-project";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MfaSettings } from "@/components/mfa-settings";
export const Route = createFileRoute("/_authenticated/account")({ component: AccountSettings });
function AccountSettings() {
  const change = useServerFn(changePassword),
    nav = useNavigate(),
    qc = useQueryClient();
  const [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <PageHeader title="Account and security" />
      <div className="w-full flex-1 space-y-6 px-4 py-5">
      <form
        className="max-w-lg space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await change({ data: { current_password: current, new_password: password } });
            clearSession();
            qc.clear();
            await nav({ to: "/login" });
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "Password change failed");
          } finally {
            setBusy(false);
            setCurrent("");
            setPassword("");
          }
        }}
      >
        <h2 className="font-semibold">Change password</h2>
        <p className="text-sm">
          Changing your password signs out every session, including this one.
        </p>
        <label className="block">
          Current password
          <Input
            required
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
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
        <Button disabled={busy}>Change password</Button>
        {message && <p role="alert">{message}</p>}
      </form>
      <MfaSettings />
      {!getSession()?.mfa_required && getSession()?.roleId === "project_manager" && (
        <Administration />
      )}
      </div>
    </>
  );
}
function Administration() {
  const list = useServerFn(listAccounts),
    manage = useServerFn(manageAccount),
    qc = useQueryClient();
  const { projects } = useCurrentProject();
  const { data, error } = useQuery({ queryKey: ["accounts"], queryFn: () => list() });
  const [email, setEmail] = useState(""),
    [name, setName] = useState(""),
    [role, setRole] = useState("client"),
    [selected, setSelected] = useState(""),
    [newRole, setNewRole] = useState("client"),
    [project, setProject] = useState(""),
    [token, setToken] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const account = data?.accounts.find((a) => a.id === selected);
  async function action(
    kind: "invite" | "update" | "revoke" | "recovery" | "membership",
    values?: Record<string, string | boolean>,
  ) {
    setBusy(true);
    setMessage("");
    setToken("");
    try {
      const result = await manage({
        data: { action: kind, ...(kind === "invite" ? {} : { id: selected }), values },
      });
      if (result.recovery_token) setToken(result.recovery_token);
      setMessage("Saved. Affected sessions have been revoked where required.");
      await qc.invalidateQueries({ queryKey: ["accounts"] });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-5 border-t pt-5">
      <h2 className="text-xl font-semibold">Workspace administration</h2>
      <p>
        Project Managers administer every project. Directory entries in the Team module do not grant
        login access.
      </p>
      {error && <p role="alert">{error.message}</p>}
      <form
        className="grid max-w-lg gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void action("invite", { email, full_name: name, role });
        }}
      >
        <h3 className="font-semibold">Invite an account</h3>
        <Input
          required
          type="email"
          aria-label="Account email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          required
          aria-label="Full name"
          placeholder="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <label>
          Role
          <select
            className="ml-2 rounded border bg-background p-2"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </label>
        <Button disabled={busy}>Create invitation</Button>
      </form>
      <div className="max-w-2xl space-y-3">
        <label>
          Manage account
          <select
            aria-label="Manage account"
            className="m-2 rounded border bg-background p-2"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setNewRole(data?.accounts.find((a) => a.id === e.target.value)?.role || "client");
              setToken("");
            }}
          >
            <option value="">Choose an account</option>
            {data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.email}
                {a.disabled ? " (disabled)" : ""}
              </option>
            ))}
          </select>
        </label>
        {account && (
          <>
            <p>
              {account.full_name} · {account.role} · {account.disabled ? "Disabled" : "Active"}
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="New role"
                className="rounded border bg-background p-2"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
              >
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
              <Button disabled={busy} onClick={() => void action("update", { role: newRole })}>
                Save role
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void action("update", { disabled: !account.disabled })}
              >
                {account.disabled ? "Enable account" : "Disable account"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void action("revoke")}>
                Revoke sessions
              </Button>
              <Button
                variant="outline"
                disabled={busy || !!account.disabled}
                onClick={() => void action("recovery")}
              >
                Issue recovery token
              </Button>
            </div>
            <p className="text-sm">
              Disabling an account blocks sign-in and invalidates sessions and recovery tokens.
              Recovery requires verifying the person's identity through your organisation's approved
              process.
            </p>
            <label>
              Project
              <select
                className="m-2 rounded border bg-background p-2"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">Choose project</option>
                {projects.map((p: { id: string; name: string }) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm">
              {account.role === "project_manager"
                ? "Administrator has access to all projects."
                : data?.memberships.some((m) => m.user_id === selected && m.project_id === project)
                  ? "Membership granted"
                  : "No explicit membership"}
            </p>
            <div className="flex gap-2">
              <Button
                disabled={
                  busy || !project || !!account.disabled || account.role === "project_manager"
                }
                onClick={() => void action("membership", { project_id: project, grant: true })}
              >
                Grant access
              </Button>
              <Button
                variant="outline"
                disabled={
                  busy || !project || !!account.disabled || account.role === "project_manager"
                }
                onClick={() => void action("membership", { project_id: project, grant: false })}
              >
                Remove access
              </Button>
            </div>
          </>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {token && (
        <div className="max-w-2xl space-y-2 rounded border p-4">
          <p>
            One-use token, valid for 30 minutes. Deliver it privately to the verified recipient.
            They can open /recover and enter it. It will not be shown again.
          </p>
          <Input readOnly aria-label="One-use recovery token" value={token} />
          <Button variant="outline" onClick={() => setToken("")}>
            Hide token
          </Button>
        </div>
      )}
      <h3 className="font-semibold">Recent security events</h3>
      <div className="max-h-64 overflow-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th>Time</th>
              <th>Action</th>
              <th>Actor</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {data?.events.map((e) => (
              <tr key={e.id}>
                <td>{e.created_at}</td>
                <td>{e.action}</td>
                <td>{data.accounts.find((a) => a.id === e.actor_id)?.email || e.actor_id}</td>
                <td>{data.accounts.find((a) => a.id === e.target_id)?.email || e.target_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
