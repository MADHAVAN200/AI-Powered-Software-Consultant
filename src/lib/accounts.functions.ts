import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireLocalAuth } from "./auth-middleware";
import { backendRequest, fetchBackend } from "./backend.server";
import { removeSessionCookie } from "./session.server";
export type Account = {
  id: string;
  email: string;
  full_name: string;
  role: string;
  disabled: number;
};
export type AccountDirectory = {
  accounts: Account[];
  memberships: Array<{ project_id: string; user_id: string }>;
  events: Array<{
    id: string;
    actor_id: string;
    target_id: string;
    action: string;
    created_at: string;
  }>;
};
export const listAccounts = createServerFn({ method: "GET" })
  .middleware([requireLocalAuth])
  .handler(async (): Promise<AccountDirectory> => fetchBackend("/accounts"));
export const manageAccount = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        action: z.enum(["invite", "update", "revoke", "recovery", "membership"]),
        values: z.record(z.string(), z.union([z.string().max(254), z.boolean()])).optional(),
      })
      .parse(input),
  )
  .handler(
    async ({
      data,
    }): Promise<{ ok?: boolean; recovery_token?: string; expires_in_minutes?: number }> => {
      if (data.action !== "invite" && !data.id) throw new Error("Account required");
      const path =
        data.action === "invite"
          ? "/accounts"
          : `/accounts/${data.id}${data.action === "update" ? "" : `/${data.action}`}`;
      return fetchBackend(path, {
        method: data.action === "update" ? "PATCH" : "POST",
        body: JSON.stringify(data.values || {}),
      });
    },
  );
export const changePassword = createServerFn({ method: "POST" })
  .middleware([requireLocalAuth])
  .validator((input: unknown) =>
    z
      .object({
        current_password: z.string().max(256),
        new_password: z.string().min(15).max(256),
        mfa_code: z.string().max(32).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const result = await fetchBackend("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(data),
    });
    removeSessionCookie();
    return result;
  });
export const recoverAccount = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        password: z.string().min(15).max(256),
        mfa_code: z.string().max(32).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const result = await backendRequest("/auth/recover", {
      method: "POST",
      body: JSON.stringify(data),
    });
    removeSessionCookie();
    return result;
  });
