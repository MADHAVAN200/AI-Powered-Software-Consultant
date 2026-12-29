import { JiraDemo } from "./jira-demo";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCurrentProject } from "@/hooks/use-current-project";
import { listConnections, connectionRecords, changeConnection } from "@/lib/connections.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AppConnection({ provider }: { provider: "github" | "jira" }) {
  const { projectId } = useCurrentProject();
  return projectId ? (
    <ConnectionPanel key={`${projectId}:${provider}`} projectId={projectId} provider={provider} />
  ) : null;
}
function ConnectionPanel({
  projectId,
  provider,
}: {
  projectId: string;
  provider: "github" | "jira";
}) {
  const list = useServerFn(listConnections),
    records = useServerFn(connectionRecords),
    change = useServerFn(changeConnection);
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false),
    [config, setConfig] = useState<Record<string, string>>({}),
    [search, setSearch] = useState("");
  const scope = { project_id: projectId, provider };
  const status = useQuery({
    queryKey: ["connections", projectId],
    queryFn: () => list({ data: { project_id: projectId } }),
  });
  const snapshot = useQuery({
    queryKey: ["connection-records", projectId, provider],
    queryFn: () => records({ data: scope }),
  });
  const connection = status.data?.connections.find((c) => c.provider === provider);
  const mutation = useMutation({
    mutationFn: (action: "connect" | "sync" | "disconnect") =>
      change({ data: { ...scope, action, ...(action === "connect" ? { config } : {}) } }),
    onSuccess: () => {
      setConfig({});
      setEditing(false);
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["connections", projectId] }),
        qc.invalidateQueries({ queryKey: ["connection-records", projectId, provider] }),
      ]),
    gcTime: 0,
  });
  const fields =
    provider === "github"
      ? [
          ["owner", "Repository owner"],
          ["repository", "Repository name"],
          ["token", "Access token (optional for public repositories)"],
        ]
      : [
          ["site", "Jira Cloud URL (https://your-site.atlassian.net)"],
          ["email", "Account email"],
          ["projectKey", "Jira project key"],
          ["token", "API token"],
        ];
  const rows = (snapshot.data?.records || []).filter((row) =>
    `${row.key || ""} ${row.title} ${row.status}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section className="space-y-4 rounded-xl border p-4" aria-label={`${provider} connection`}>
      <h2 className="text-lg font-semibold">
        {provider === "github" ? "GitHub repository and pull requests" : "Jira issues"}
      </h2>
      <p className="text-sm text-muted-foreground">
        Read-only import. Imported records are stored in the local SQLite database. Sync manually to
        refresh them.
      </p>
      {status.isLoading ? (
        <p>Loading connection…</p>
      ) : (
        <p>
          {connection
            ? `Status: ${connection.status} · ${connection.count} saved records`
            : "No connection configured."}
        </p>
      )}
      {connection && (
        <p className="text-sm">
          {provider === "github"
            ? `${connection.config.owner}/${connection.config.repository}`
            : `${connection.config.site} · ${connection.config.projectKey}`}{" "}
          · Last successful sync:{" "}
          {connection.last_synced_at
            ? new Date(connection.last_synced_at).toLocaleString()
            : "Never"}
        </p>
      )}
      {(status.error || snapshot.error || mutation.error || connection?.last_error) && (
        <p role="alert" className="text-sm text-destructive">
          {status.error?.message ||
            snapshot.error?.message ||
            mutation.error?.message ||
            connection?.last_error}
        </p>
      )}
      {status.data?.canManage && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => {
              setEditing(!editing);
              setConfig({});
            }}
          >
            {editing ? "Cancel" : connection ? "Replace connection" : "Connect"}
          </Button>
          {connection && (
            <>
              <Button
                disabled={mutation.isPending || connection.status === "syncing"}
                onClick={() => mutation.mutate("sync")}
              >
                {mutation.isPending ? "Working…" : "Sync now"}
              </Button>
              <Button
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Remove this connection, its saved credential and imported snapshot? Local authored records are retained.",
                    )
                  )
                    mutation.mutate("disconnect");
                }}
              >
                Disconnect
              </Button>
            </>
          )}
        </div>
      )}
      {editing && (
        <form
          className="grid max-w-xl gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate("connect");
          }}
        >
          <p className="text-sm">
            {provider === "github"
              ? "Public repositories work without a token, subject to GitHub's anonymous rate limits. For private repositories, use a token restricted to this repository with Metadata and Pull requests read permissions."
              : "Use a Jira Cloud service account with Browse Projects access and an unscoped API token for this site. Scoped tokens and Jira Data Center are not supported yet."}{" "}
            Credentials are encrypted before storage. Replacing a connection clears its old imported
            snapshot.
          </p>
          {fields.map(([name, label]) => (
            <label key={name} className="text-sm">
              {label}
              <Input
                required={!(provider === "github" && name === "token")}
                type={name === "token" ? "password" : name === "email" ? "email" : "text"}
                autoComplete="off"
                maxLength={name === "token" ? 4096 : 254}
                value={config[name] || ""}
                onChange={(e) => setConfig({ ...config, [name]: e.target.value })}
              />
            </label>
          ))}
          <Button disabled={mutation.isPending} type="submit">
            {mutation.isPending ? "Checking access…" : "Verify and save"}
          </Button>
        </form>
      )}
      {provider === "jira" && <JiraDemo projectId={projectId} canManage={status.data?.canManage === true} />}
      <Input
        aria-label="Search imported records"
        placeholder="Search imported records"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {snapshot.isLoading ? (
        <p>Loading saved records…</p>
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">
          No matching imported records. Connect and sync to populate this list.
        </p>
      ) : (
        <>
          <p className="text-sm">
            Showing {Math.min(rows.length, 100)} of {rows.length} matching records.
          </p>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Record</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Provider update</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 100).map((row) => (
                  <tr key={`${row.kind}:${row.id}`} className="border-t">
                    <td className="p-2">
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        {row.key} {row.title}
                      </a>
                    </td>
                    <td className="p-2">{row.status}</td>
                    <td className="p-2">{row.updated_at || "Not supplied"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
