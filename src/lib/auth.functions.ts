import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { backendRequest, fetchBackend } from "./backend.server";
import type { Session } from "./roles";
import { sessionToken, saveSessionCookie, removeSessionCookie } from "./session.server";
export const loginAccount = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        email: z.string().email(),
        password: z.string().min(1).max(256),
        role: z.string(),
        mfa_code: z.string().max(32).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<Session | { verify: true }> => {
    try {
      const { access_token, ...profile } = await backendRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify(data),
      });
      saveSessionCookie(access_token, profile.expires_at);
      return profile;
    } catch (error) {
      if (error instanceof Error && error.message === "Invalid or previously used MFA code")
        return { verify: true };
      throw error;
    }
  });
export const currentAccount = createServerFn({ method: "GET" }).handler(
  async (): Promise<Session | null> => {
    if (!sessionToken()) return null;
    try {
      const user = await fetchBackend("/auth/me");
      return {
        userId: user.id,
        username: user.email,
        roleId: user.role,
        full_name: user.full_name,
        expires_at: user.expires_at,
        mfa_required: user.mfa_required,
      };
    } catch (error) {
      if (error instanceof Error && "status" in error && error.status === 401) return null;
      throw error;
    }
  },
);
export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  try {
    if (sessionToken()) await fetchBackend("/auth/logout", { method: "POST" });
  } finally {
    removeSessionCookie();
  }
  return { ok: true };
});
