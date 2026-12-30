import { sessionToken } from './session.server';

export async function backendRequest(path: string, options: RequestInit = {}) {
  await import("../../backend/src/config/env.js");
  const base = (process.env.BACKEND_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
  const response = await fetch(`${base}/api/v1${path}`, {
    ...options,
    signal: options.signal || AbortSignal.timeout(60_000),
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Object.assign(new Error(
      typeof body.error === "string" ? body.error : `Request failed (${response.status})`,
    ), { status: response.status });
  }
  return response.json();
}
export function fetchBackend(path: string, options: RequestInit = {}) {
  const token = sessionToken();
  const authorization = token ? `Bearer ${token}` : undefined;
  return backendRequest(path, {
    ...options,
    headers: { ...options.headers, ...(authorization ? { Authorization: authorization } : {}) },
  });
}
