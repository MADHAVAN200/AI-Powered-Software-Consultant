import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireLocalAuth } from "./auth-middleware";
import { fetchBackend } from "./backend.server";
const scope = z.object({ project_id: z.guid(), provider: z.enum(["github", "jira"]) });
export type Connection = {
  provider: "github" | "jira";
  config: Record<string, string>;
  status: string;
  last_synced_at: string | null;
  last_error: string | null;
  count: number;
};
export type SourceRecord = {
  id: string;
  kind: string;
  key?: string;
  title: string;
  status: string;
  url: string;
  updated_at: string;
};
export const listConnections = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) => scope.pick({ project_id: true }).parse(input))
  .handler(async ({ data }): Promise<{ canManage: boolean; connections: Connection[] }> =>
    fetchBackend(`/projects/${data.project_id}/connections`),
  );
export const connectionRecords = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) => scope.parse(input))
  .handler(async ({ data }): Promise<{ records: SourceRecord[]; last_synced_at: string | null }> =>
    fetchBackend(`/projects/${data.project_id}/connections/${data.provider}/records`),
  );
export const changeConnection = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) =>
    scope
      .extend({
        action: z.enum(["connect", "sync", "disconnect"]),
        config: z.record(z.string(), z.string().max(4096)).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; count?: number }> =>
    fetchBackend(
      `/projects/${data.project_id}/connections/${data.provider}${data.action === "sync" ? "/sync" : ""}`,
      {
        method: data.action === "disconnect" ? "DELETE" : "POST",
        body: data.action === "connect" ? JSON.stringify(data.config) : undefined,
      },
    ),
  );


export const getJiraDemo = createServerFn({method:'GET'})
  .middleware([requireLocalAuth])
  .validator((input:unknown)=>scope.pick({project_id:true}).parse(input))
  .handler(async({data}):Promise<{demo:true;records:Array<{id:string;issue_key:string;title:string;status:string;issue_type:string;priority:string}>}>=>fetchBackend(`/projects/${data.project_id}/connections/jira/demo`));
export const changeJiraDemo = createServerFn({method:'POST'})
  .middleware([requireLocalAuth])
  .validator((input:unknown)=>z.object({project_id:z.guid(),action:z.enum(['load','remove'])}).parse(input))
  .handler(async({data}):Promise<{ok:boolean}>=>fetchBackend(`/projects/${data.project_id}/connections/jira/demo`,{method:data.action==='load'?'POST':'DELETE'}));
