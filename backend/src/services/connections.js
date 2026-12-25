import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";

export const providerSchema = z.enum(["github", "jira"]);
const token = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[\x21-\x7e]+$/);
export const connectionSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.literal("github"),
      token: z.union([token, z.literal("")]).default(""),
      owner: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/),
      repository: z
        .string()
        .regex(/^[a-zA-Z0-9_.-]{1,100}$/)
        .refine((s) => s !== "." && s !== ".."),
    })
    .strict(),
  z
    .object({
      provider: z.literal("jira"),
      token,
      site: z.string().regex(/^https:\/\/[a-z0-9][a-z0-9-]*\.atlassian\.net$/),
      email: z.string().email().max(254),
      projectKey: z.string().regex(/^[A-Z][A-Z0-9_]{0,49}$/),
    })
    .strict(),
]);
function encryptionKey() {
  const value = process.env.INTEGRATION_ENCRYPTION_KEY || "";
  if (!/^[a-fA-F0-9]{64}$/.test(value))
    throw Object.assign(
      new Error(
        "Configure INTEGRATION_ENCRYPTION_KEY as 64 hexadecimal characters before connecting apps",
      ),
      { status: 503 },
    );
  return Buffer.from(value, "hex");
}
export function encryptCredential(secret, scope) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(scope));
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString("base64")).join(".");
}
export function decryptCredential(value, scope) {
  const [iv, tag, encrypted] = value.split(".").map((s) => Buffer.from(s, "base64"));
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(encrypted), cipher.final()]).toString("utf8");
}
const upstreamError = (message) => Object.assign(new Error(message), { status: 502 });

// Only provider-owned hosts, fixed paths, no redirects, bounded response and runtime.
export async function providerRequest(config, secret, path, options = {}, fetcher = fetch) {
  const base = config.provider === "github" ? "https://api.github.com" : config.site;
  if (
    base !== "https://api.github.com" &&
    !/^https:\/\/[a-z0-9][a-z0-9-]*\.atlassian\.net$/.test(base)
  )
    throw upstreamError("Invalid provider host");
  if (!path.startsWith("/") || path.startsWith("//")) throw upstreamError("Invalid provider path");
  const headers =
    config.provider === "github"
      ? {
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "AI-Software-Consultant",
        }
      : {
          Authorization: `Basic ${Buffer.from(`${config.email}:${secret}`).toString("base64")}`,
          Accept: "application/json",
        };
  const response = await fetcher(base + path, {
    ...options,
    headers: { ...headers, "Content-Type": "application/json" },
    redirect: "error",
    signal: options.signal || AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if ([401, 403].includes(response.status))
      throw upstreamError(
        "Provider denied access. Check credential expiry, permissions and organisation approval.",
      );
    if (response.status === 429) throw upstreamError("Provider rate limit reached. Retry later.");
    if (response.status === 404)
      throw upstreamError("Provider resource not found or not accessible to this credential.");
    throw upstreamError(`Provider request failed (HTTP ${response.status}).`);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8 * 1024 * 1024)
        throw upstreamError("Provider response exceeds the 8 MB safety limit.");
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const text = (value, length = 2000) => (typeof value === "string" ? value.slice(0, length) : "");
export async function collectSnapshot(config, secret, fetcher = fetch, verifyOnly = false) {
  const signal = AbortSignal.timeout(45000);
  const request = (path, options) =>
    providerRequest(config, secret, path, { ...options, signal }, fetcher);
  const items = [];
  if (config.provider === "github") {
    const path = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repository)}`;
    const repo = await request(path);
    if (!repo.id || typeof repo.full_name !== "string")
      throw upstreamError("Invalid repository response");
    items.push({
      id: String(repo.id),
      kind: "repository",
      title: text(repo.full_name),
      status: repo.archived ? "archived" : "active",
      url: `https://github.com/${config.owner}/${config.repository}`,
      updated_at: text(repo.updated_at),
      description: text(repo.description),
    });
    for (let page = 1; page <= 50; page++) {
      const pulls = await request(
        `${path}/pulls?state=all&sort=updated&direction=desc&per_page=100&page=${page}`,
      );
      if (!Array.isArray(pulls)) throw upstreamError("Invalid pull request response");
      for (const pr of pulls) {
        if (!pr.id || !Number.isSafeInteger(pr.number))
          throw upstreamError("Invalid pull request identifier");
        items.push({
          id: String(pr.id),
          kind: "pull_request",
          key: `#${pr.number}`,
          title: text(pr.title),
          status: text(pr.state),
          url: `https://github.com/${config.owner}/${config.repository}/pull/${pr.number}`,
          updated_at: text(pr.updated_at),
          author: text(pr.user?.login),
          description: text(pr.body),
        });
      }
      if (verifyOnly || pulls.length < 100) return items;
    }
  } else {
    const project = await request(`/rest/api/3/project/${encodeURIComponent(config.projectKey)}`);
    if (!project.id || project.key !== config.projectKey)
      throw upstreamError("Invalid Jira project response");
    let nextPageToken;
    const seen = new Set();
    for (let page = 0; page < 50; page++) {
      const result = await request("/rest/api/3/search/jql", {
        method: "POST",
        body: JSON.stringify({
          jql: `project = "${config.projectKey}" ORDER BY updated DESC, key ASC`,
          maxResults: 100,
          fields: ["summary", "status", "updated", "issuetype", "priority"],
          ...(nextPageToken ? { nextPageToken } : {}),
        }),
      });
      if (!Array.isArray(result.issues)) throw upstreamError("Invalid Jira search response");
      for (const issue of result.issues) {
        if (!issue.id || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issue.key))
          throw upstreamError("Invalid Jira issue identifier");
        items.push({
          id: String(issue.id),
          kind: "issue",
          key: issue.key,
          title: text(issue.fields?.summary),
          status: text(issue.fields?.status?.name),
          url: `${config.site}/browse/${issue.key}`,
          updated_at: text(issue.fields?.updated),
          issue_type: text(issue.fields?.issuetype?.name),
          priority: text(issue.fields?.priority?.name),
        });
      }
      if (verifyOnly || result.isLast === true) return items;
      if (!result.nextPageToken || seen.has(result.nextPageToken))
        throw upstreamError(
          "Provider returned incomplete or repeated pagination. Previous snapshot retained.",
        );
      nextPageToken = result.nextPageToken;
      seen.add(nextPageToken);
    }
  }
  throw upstreamError(
    "Sync exceeds 5,000 records. Narrow the connected scope before retrying; previous snapshot retained.",
  );
}
