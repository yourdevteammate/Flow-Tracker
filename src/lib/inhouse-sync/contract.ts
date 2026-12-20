import { z } from "zod";

/**
 * Two-way sync contract with the in-house platform.
 * Inbound:  POST /api/public/sync/v1/event  (Bearer workspace API key)
 * Outbound: POST <webhook url>              (X-Sync-Signature: sha256=<hmac of raw body>)
 * Both directions use the same JSON shape. Database rules live in
 * private.apply_inhouse_event / private.sync_payload; this file only validates.
 */
export const SYNC_EVENTS = [
  "project.created", "project.updated", "project.deleted",
  "task.created", "task.updated", "task.deleted",
] as const;
export type SyncEvent = (typeof SYNC_EVENTS)[number];

export const PROJECT_STATUSES = ["planned", "active", "on_hold", "completed", "archived"] as const;
export const TASK_STATES = ["todo", "in_progress", "blocked", "completed", "cancelled"] as const;
/** `medium` is accepted as an alias of `normal`. */
export const TASK_PRIORITIES = ["low", "normal", "medium", "high", "urgent"] as const;

export const MAX_SYNC_BODY_BYTES = 64 * 1024;
export const MAX_DELIVERY_ATTEMPTS = 8;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullable().optional();
const flowtrackerId = z.string().uuid().nullable().optional();
const externalId = z.string().trim().min(1).max(200).nullable().optional();

const projectSchema = z.object({
  flowtracker_id: flowtrackerId,
  external_id: externalId,
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10000).nullable().optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  start_date: day,
  due_date: day,
}).refine((p) => !!p.flowtracker_id || !!p.external_id, { message: "project needs flowtracker_id or external_id" });

const taskSchema = z.object({
  flowtracker_id: flowtrackerId,
  external_id: externalId,
  title: z.string().trim().min(1).max(500).optional(),
  description: z.string().max(20000).nullable().optional(),
  /** Column name, e.g. "To Do". Unknown names create a new column. */
  status: z.string().trim().min(1).max(80).nullable().optional(),
  state: z.enum(TASK_STATES).optional(),
  is_completed: z.boolean().optional(),
  priority: z.enum(TASK_PRIORITIES).nullable().optional(),
  start_date: day,
  due_date: day,
  estimated_minutes: z.number().int().min(0).max(10_000_000).nullable().optional(),
  assignee_email: z.string().trim().max(320).nullable().optional(),
  assignee_emails: z.array(z.string().trim().min(3).max(320)).max(50).optional(),
  parent: z.object({ flowtracker_id: flowtrackerId, external_id: externalId }).nullable().optional(),
}).refine((t) => !!t.flowtracker_id || !!t.external_id, { message: "task needs flowtracker_id or external_id" });

export const inboundSyncSchema = z.object({
  event: z.enum(SYNC_EVENTS),
  timestamp: z.string().datetime({ offset: true }).optional(),
  project: projectSchema,
  task: taskSchema.nullable().optional(),
}).refine((e) => !e.event.startsWith("task.") || !!e.task, { message: "task events need a task object", path: ["task"] });

export type InboundSyncEvent = z.infer<typeof inboundSyncSchema>;

export type ParsedSync =
  | { ok: true; value: InboundSyncEvent }
  | { ok: false; details: { field: string; message: string }[] };

export function parseInboundSync(raw: unknown): ParsedSync {
  const result = inboundSyncSchema.safeParse(raw);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    details: result.error.issues.map((issue) => ({ field: issue.path.join(".") || "(body)", message: issue.message })),
  };
}

/** Returns an error message, or null when the address may receive webhooks. */
export function webhookUrlError(input: string): string | null {
  const value = input.trim();
  if (!value) return "Enter the address of your platform's webhook";
  if (value.length > 500) return "That address is too long";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter a full address starting with https://";
  }
  if (url.protocol !== "https:") return "The address must start with https://";
  if (url.username || url.password) return "Do not put a username or password in the address";
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (
    host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") ||
    isIpv4 || host.includes(":") || !host.includes(".")
  ) {
    return "Use a public domain name, not a local or numeric address";
  }
  return null;
}

/** Seconds to wait before the next attempt, or null when the delivery should stop. */
export function retryDelaySeconds(attempts: number, statusCode: number | null): number | null {
  if (attempts >= MAX_DELIVERY_ATTEMPTS) return null;
  // The receiver understood the request and refused it: retrying cannot help.
  if (statusCode !== null && statusCode >= 400 && statusCode < 500 && ![408, 409, 425, 429].includes(statusCode)) return null;
  return Math.min(30 * 2 ** Math.max(attempts - 1, 0), 3600);
}

export async function signBody(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return "sha256=" + Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Reads the other platform's id for the record out of its webhook reply, if it sent one. */
export function externalIdFromReply(text: string, entityType: "project" | "task"): string | null {
  if (!text || text.length > 20_000) return null;
  try {
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== "object") return null;
    const record = body as Record<string, unknown>;
    const nested = record[entityType];
    const candidate =
      nested && typeof nested === "object" ? (nested as Record<string, unknown>)["external_id"] : record["external_id"];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 200);
    if (typeof candidate === "number" && Number.isFinite(candidate)) return String(candidate);
    return null;
  } catch {
    return null;
  }
}

/** Address the in-house platform sends its changes to. */
export const PUBLIC_SYNC_ENDPOINT = "https://flowtracker.live/api/public/sync/v1/event";
