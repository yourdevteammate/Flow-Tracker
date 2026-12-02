import { z } from "zod";

/**
 * Inbound project-update contract (POST /api/public/project-updates).
 * A future field-mapping adapter transforms another system's shape into this
 * object before validation; unknown data travels in `extra` untouched.
 */
export const UPDATE_TAGS = ["on_track", "at_risk", "blocked"] as const;
export type UpdateTag = (typeof UPDATE_TAGS)[number];

export const TAG_LABEL: Record<UpdateTag, string> = { on_track: "On track", at_risk: "At risk", blocked: "Blocked" };

const projectRef = z.union([
  z.object({ id: z.string().uuid() }).strict(),
  z.object({ name: z.string().trim().min(1).max(200) }).strict(),
  z.object({ mimas_id: z.string().trim().min(1).max(100) }).strict(),
]);

export const inboundUpdateSchema = z.object({
  external_id: z.string().trim().min(1).max(200),
  project: projectRef,
  author_name: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(10000),
  tag: z.enum(UPDATE_TAGS).nullable().optional(),
  occurred_at: z.string().datetime({ offset: true }).optional(),
  source_system: z.string().trim().min(1).max(60).optional(),
  extra: z.record(z.string(), z.unknown()).optional(),
});

export type InboundUpdate = z.infer<typeof inboundUpdateSchema>;

export const MAX_BODY_BYTES = 64 * 1024;
const MAX_EXTRA_BYTES = 16 * 1024;
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

export type ParseResult =
  | { ok: true; value: InboundUpdate }
  | { ok: false; details: { field: string; message: string }[] };

export function parseInboundUpdate(input: unknown, now: Date = new Date()): ParseResult {
  const r = inboundUpdateSchema.safeParse(input);
  if (!r.success) {
    return { ok: false, details: r.error.issues.map((i) => ({ field: i.path.join(".") || "(body)", message: i.message })) };
  }
  const details: { field: string; message: string }[] = [];
  if (r.data.occurred_at && new Date(r.data.occurred_at).getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    details.push({ field: "occurred_at", message: "Must not be more than 5 minutes in the future" });
  }
  if (r.data.extra && new TextEncoder().encode(JSON.stringify(r.data.extra)).length > MAX_EXTRA_BYTES) {
    details.push({ field: "extra", message: "Must be at most 16 KB" });
  }
  return details.length ? { ok: false, details } : { ok: true, value: r.data };
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
