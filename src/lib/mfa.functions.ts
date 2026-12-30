import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { fetchBackend } from "./backend.server";
import { removeSessionCookie } from "./session.server";
// Backend session validation allows enrollment-only sessions on these routes.
export const mfaStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ enabled: boolean; required: boolean; backup_codes_remaining: number }> =>
    fetchBackend("/auth/mfa"),
);
export const manageMfa = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("setup"), password: z.string().max(256) }),
        z.object({ action: z.literal("confirm"), code: z.string().regex(/^\d{6}$/) }),
        z.object({
          action: z.literal("disable"),
          password: z.string().max(256),
          code: z.string().max(32),
        }),
      ])
      .parse(input),
  )
  .handler(
    async ({ data }): Promise<{ secret?: string; backup_codes?: string[]; ok?: boolean }> => {
      const { action, ...body } = data;
      const result = await fetchBackend(`/auth/mfa/${action}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (action !== "setup") removeSessionCookie();
      return result;
    },
  );
