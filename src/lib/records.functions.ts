import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireLocalAuth } from "./auth-middleware";
import { fetchBackend } from "./backend.server";
const scope = z.object({
  project_id: z.guid(),
  module: z.enum([
    "architecture",
    "database",
    "api",
    "repository",
    "uiux",
    "tests",
    "risks",
    "knowledge",
    "team",
  ]),
});
export type RecordField = {
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
};
export type StoredRow = Record<string, string | number | null>;
export type RecordSection = {
  table: string;
  fields: RecordField[];
  rows: StoredRow[];
  total: number;
};
export const getModuleRecords = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) => scope.parse(input))
  .handler(async ({ data }): Promise<{ sections: RecordSection[]; canWrite: boolean }> =>
    fetchBackend(`/projects/${data.project_id}/records/${data.module}`),
  );
export const saveModuleRecord = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) =>
    scope
      .extend({
        table: z.string().regex(/^[a-z_]+$/),
        id: z.string().optional(),
        values: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
      })
      .parse(input),
  )
  .handler(async ({ data }) =>
    fetchBackend(`/projects/${data.project_id}/records/${data.module}/${data.table}`, {
      method: "POST",
      body: JSON.stringify({ id: data.id, values: data.values }),
    }),
  );

export const getConsultationHistory = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) =>
    z.object({ project_id: z.guid(), module: z.string().max(40) }).parse(input),
  )
  .handler(
    async ({
      data,
    }): Promise<
      Array<{ id: string; created_at: string; content: { prompt: string; response: string } }>
    > =>
      fetchBackend(
        `/ai/consultations?project_id=${data.project_id}&module=${encodeURIComponent(data.module)}`,
      ),
  );

export const getFormOptions = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) => scope.pick({ project_id: true }).parse(input))
  .handler(
    async ({
      data,
    }): Promise<{
      requirements: { id: string; code: string; title: string }[];
      people: string[];
    }> => fetchBackend(`/projects/${data.project_id}/records/form/options`),
  );
