/**
 * Server-only Asana client. Tokens live in Supabase Vault and are read through
 * a service-role RPC, so they never reach the browser. Refresh happens here,
 * transparently, and a failed refresh flips the connection into an error state
 * the UI can show.
 */

import { assertOutboundCallAllowed } from "../policy";

const ASANA_API = "https://app.asana.com/api/1.0";
const ASANA_TOKEN_URL = "https://app.asana.com/-/oauth_token";
const ASANA_AUTHORIZE_URL = "https://app.asana.com/-/oauth_authorize";

export interface AsanaCredentials {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number; // epoch ms
}

export class AsanaAuthError extends Error {}

export const CALLBACK_PATH = "/api/public/integrations/asana/callback";

/**
 * Asana only accepts redirect URLs registered on the developer app, so the
 * value must be identical when starting the flow and when exchanging the code.
 * It never depends on which host (preview, local, production) started it.
 */
export function resolveRedirectUri(): string {
  const configured = process.env["ASANA_REDIRECT_URI"];
  if (configured) return configured.trim();
  const origin = process.env["APP_PUBLIC_URL"] ?? "https://time-weave-ops.lovable.app";
  return new URL(CALLBACK_PATH, origin).toString();
}

export function asanaClientId(): string {
  const value = process.env["ASANA_CLIENT_ID"];
  if (!value) throw new Error("ASANA_CLIENT_ID is not configured");
  return value;
}

function asanaClientSecret(): string {
  const value = process.env["ASANA_CLIENT_SECRET"];
  if (!value) throw new Error("ASANA_CLIENT_SECRET is not configured");
  return value;
}

export function authorizeUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: asanaClientId(),
    redirect_uri: redirectUri,
    response_type: "code",
    state,
    scope: "default",
  });
  return `${ASANA_AUTHORIZE_URL}?${params.toString()}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  data?: { gid?: string; name?: string; email?: string };
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(ASANA_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new AsanaAuthError(`Asana token request failed [${response.status}]: ${text}`);
  }
  return JSON.parse(text) as TokenResponse;
}

export async function exchangeCode(
  code: string,
  redirectUri: string,
): Promise<AsanaCredentials & { account: { gid?: string; name?: string; email?: string } }> {
  const token = await tokenRequest({
    grant_type: "authorization_code",
    client_id: asanaClientId(),
    client_secret: asanaClientSecret(),
    redirect_uri: redirectUri,
    code,
  });
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
    account: token.data ?? {},
  };
}

export async function refreshCredentials(
  credentials: AsanaCredentials,
): Promise<AsanaCredentials> {
  if (!credentials.refreshToken) {
    throw new AsanaAuthError("Asana did not provide a refresh token; reconnect required");
  }
  const token = await tokenRequest({
    grant_type: "refresh_token",
    client_id: asanaClientId(),
    client_secret: asanaClientSecret(),
    refresh_token: credentials.refreshToken,
  });
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? credentials.refreshToken,
    expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Single Asana API call with rate-limit backoff.
 *
 * Policy gate: outbound_delete_forbidden. Every call passes through
 * assertOutboundCallAllowed, so no DELETE verb and no removal-style endpoint
 * can ever reach Asana, whatever a future caller asks for.
 */
export async function asanaFetch<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
  attempt = 0,
): Promise<T> {
  assertOutboundCallAllowed(String(init.method ?? "GET"), path);
  const response = await fetch(`${ASANA_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 429 && attempt < 3) {
    const retryAfter = Number(response.headers.get("Retry-After") ?? "5");
    await sleep(Math.min(Number.isFinite(retryAfter) ? retryAfter : 5, 30) * 1000);
    return asanaFetch<T>(accessToken, path, init, attempt + 1);
  }

  const text = await response.text();
  if (response.status === 401) {
    throw new AsanaAuthError(`Asana rejected the access token: ${text}`);
  }
  if (!response.ok) {
    throw new Error(`Asana request failed [${response.status}] ${path}: ${text}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

export interface AsanaWorkspace {
  gid: string;
  name: string;
}

export interface AsanaProject {
  gid: string;
  name: string;
  archived: boolean;
  permalink_url?: string;
  modified_at?: string;
  notes?: string;
}

export interface AsanaTask {
  gid: string;
  name: string;
  completed: boolean;
  modified_at?: string;
  due_on?: string | null;
  notes?: string;
  permalink_url?: string;
  resource_subtype?: string;
}

export async function listWorkspaces(token: string): Promise<AsanaWorkspace[]> {
  const res = await asanaFetch<{ data: AsanaWorkspace[] }>(token, "/workspaces?limit=100");
  return res.data ?? [];
}

export async function listProjects(token: string, workspaceGid: string): Promise<AsanaProject[]> {
  const res = await asanaFetch<{ data: AsanaProject[] }>(
    token,
    `/projects?workspace=${encodeURIComponent(workspaceGid)}&limit=100&opt_fields=gid,name,archived,permalink_url,modified_at`,
  );
  return res.data ?? [];
}

export async function getProject(token: string, projectGid: string): Promise<AsanaProject> {
  const res = await asanaFetch<{ data: AsanaProject }>(
    token,
    `/projects/${encodeURIComponent(projectGid)}?opt_fields=gid,name,archived,permalink_url,modified_at,notes`,
  );
  return res.data;
}

export async function listProjectTasks(token: string, projectGid: string): Promise<AsanaTask[]> {
  const fields = "gid,name,completed,modified_at,due_on,notes,permalink_url,resource_subtype";
  let path =
    `/tasks?project=${encodeURIComponent(projectGid)}&limit=100&opt_fields=${fields}`;
  const all: AsanaTask[] = [];
  // Asana paginates with an offset token; cap the pages so one runaway project
  // cannot spin forever.
  for (let page = 0; page < 20; page += 1) {
    const res = await asanaFetch<{ data: AsanaTask[]; next_page?: { offset: string } | null }>(
      token,
      path,
    );
    all.push(...(res.data ?? []));
    const offset = res.next_page?.offset;
    if (!offset) break;
    path = `/tasks?project=${encodeURIComponent(projectGid)}&limit=100&opt_fields=${fields}&offset=${encodeURIComponent(offset)}`;
  }
  return all;
}

/**
 * The ONLY outbound write this integration performs: a narrow PUT that toggles
 * the `completed` field on an already-synced Asana task. Un-completing maps to
 * the same update — never a delete-then-recreate.
 */
export async function setTaskCompleted(
  token: string,
  taskGid: string,
  completed: boolean,
): Promise<void> {
  await asanaFetch(token, `/tasks/${encodeURIComponent(taskGid)}`, {
    method: "PUT",
    body: JSON.stringify({ data: { completed } }),
  });
}

export const ASANA_TASK_URL = (gid: string) => `https://app.asana.com/0/0/${gid}`;
export const ASANA_PROJECT_URL = (gid: string) => `https://app.asana.com/0/${gid}`;

/* ---------------------------------------------------------------------------
 * Webhooks (event subscriptions)
 *
 * These calls manage OUR subscription with Asana. They never read, write or
 * remove any project or task. Creating one triggers Asana's handshake: Asana
 * immediately POSTs to `target` with an X-Hook-Secret header, and this request
 * only returns once our receiver has echoed that header back.
 * ------------------------------------------------------------------------- */

export interface AsanaWebhook {
  gid: string;
  resource?: { gid: string };
  target?: string;
  active?: boolean;
}

export async function createWebhook(
  token: string,
  resourceGid: string,
  target: string,
): Promise<AsanaWebhook> {
  const res = await asanaFetch<{ data: AsanaWebhook }>(token, "/webhooks", {
    method: "POST",
    body: JSON.stringify({
      data: {
        resource: resourceGid,
        target,
        filters: [
          { resource_type: "task", action: "changed" },
          { resource_type: "task", action: "added" },
          { resource_type: "task", action: "removed" },
          { resource_type: "task", action: "deleted" },
          { resource_type: "project", action: "changed" },
        ],
      },
    }),
  });
  return res.data;
}

/**
 * Unsubscribes our own event subscription. Permitted by the single documented
 * exception in the outbound-delete policy; it removes nothing the customer owns.
 */
export async function deleteWebhook(token: string, webhookGid: string): Promise<void> {
  await asanaFetch(token, `/webhooks/${encodeURIComponent(webhookGid)}`, { method: "DELETE" });
}

export async function listWebhooks(
  token: string,
  workspaceGid: string,
): Promise<AsanaWebhook[]> {
  const res = await asanaFetch<{ data: AsanaWebhook[] }>(
    token,
    `/webhooks?workspace=${encodeURIComponent(workspaceGid)}&limit=100&opt_fields=gid,resource,target,active`,
  );
  return res.data ?? [];
}

export async function getTask(token: string, taskGid: string): Promise<AsanaTask> {
  const res = await asanaFetch<{ data: AsanaTask }>(
    token,
    `/tasks/${encodeURIComponent(taskGid)}?opt_fields=gid,name,completed,modified_at,due_on,notes,permalink_url,resource_subtype`,
  );
  return res.data;
}

/* ---------------------------------------------------------------------------
 * Push-create (CREATE ONLY)
 *
 * These are the only outbound writes that make new content in Asana. They are
 * used once, right after a project is created here, and never again: renames,
 * edits and deletions on our side are never pushed. Nothing here removes or
 * archives anything in Asana — the outbound-delete ban is untouched.
 * ------------------------------------------------------------------------- */

export interface AsanaTeam {
  gid: string;
  name: string;
}

export async function listTeams(token: string, workspaceGid: string): Promise<AsanaTeam[]> {
  const res = await asanaFetch<{ data: AsanaTeam[] }>(
    token,
    `/workspaces/${encodeURIComponent(workspaceGid)}/teams?limit=100&opt_fields=gid,name`,
  );
  return res.data ?? [];
}

export async function createAsanaProject(
  token: string,
  input: { workspaceGid: string; teamGid?: string | null; name: string; notes?: string | null },
): Promise<AsanaProject> {
  const body: Record<string, unknown> = {
    name: input.name,
    workspace: input.workspaceGid,
  };
  if (input.teamGid) body["team"] = input.teamGid;
  if (input.notes) body["notes"] = input.notes;
  const res = await asanaFetch<{ data: AsanaProject }>(token, "/projects", {
    method: "POST",
    body: JSON.stringify({ data: body }),
  });
  return res.data;
}

export async function createAsanaSection(
  token: string,
  projectGid: string,
  name: string,
): Promise<{ gid: string; name: string }> {
  const res = await asanaFetch<{ data: { gid: string; name: string } }>(
    token,
    `/projects/${encodeURIComponent(projectGid)}/sections`,
    { method: "POST", body: JSON.stringify({ data: { name } }) },
  );
  return res.data;
}
