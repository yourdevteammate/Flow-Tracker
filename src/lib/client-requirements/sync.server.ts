import { appUserReconnectRequired, callAsAppUser } from "@/integrations/lovable/appUserConnector";
import { getConnectionForUser, markReconnectRequired } from "@/lib/appUserConnections.server";
import { GATEWAY_BASE_URL, GMAIL_CONNECTOR_ID, GMAIL_READ_SCOPES } from "@/lib/gmail/constants";
import { buildGmailQuery, pickTargets, REQUIREMENT_KINDS, senderAddress, type RequirementKind } from "./logic";

const MAX_MESSAGES_PER_RUN = 25;
const MAX_BODY_CHARS = 8000;

interface OwnedProject { id: string; name: string; description: string | null; emails: string[] }
export interface SyncResult { status: "ok" | "not_connected" | "reconnect_required" | "error"; processed: number; created: number; error?: string }

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Projects whose owner is this user and that have client emails set. */
async function ownedProjects(userId: string, onlyProjectId?: string): Promise<OwnedProject[]> {
  const db = await admin();
  const { data: memberships, error: mErr } = await db.from("organization_memberships")
    .select("id").eq("user_id", userId).eq("status", "active");
  if (mErr) throw mErr;
  const ids = (memberships ?? []).map((m) => m.id);
  let q = db.from("projects").select("id, name, description, created_by, project_owner_membership_id").is("deleted_at", null);
  if (onlyProjectId) q = q.eq("id", onlyProjectId);
  const { data: projects, error: pErr } = await q;
  if (pErr) throw pErr;
  const mine = (projects ?? []).filter((p) =>
    p.project_owner_membership_id ? ids.includes(p.project_owner_membership_id) : p.created_by === userId,
  );
  if (!mine.length) return [];
  const { data: emails, error: eErr } = await db.from("project_client_emails").select("project_id, email")
    .in("project_id", mine.map((p) => p.id));
  if (eErr) throw eErr;
  return mine
    .map((p) => ({ id: p.id, name: p.name, description: p.description, emails: (emails ?? []).filter((e) => e.project_id === p.id).map((e) => e.email) }))
    .filter((p) => p.emails.length > 0);
}

interface GmailPart { mimeType?: string; body?: { data?: string }; parts?: GmailPart[]; headers?: { name: string; value: string }[] }
interface GmailMessage { id: string; threadId?: string; internalDate?: string; snippet?: string; labelIds?: string[]; payload?: GmailPart }

function decode(data: string): string {
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function findBody(part: GmailPart | undefined, mime: string): string | null {
  if (!part) return null;
  if (part.mimeType === mime && part.body?.data) return decode(part.body.data);
  for (const child of part.parts ?? []) {
    const found = findBody(child, mime);
    if (found) return found;
  }
  return null;
}

function messageText(msg: GmailMessage): string {
  const plain = findBody(msg.payload, "text/plain");
  if (plain) return plain;
  const html = findBody(msg.payload, "text/html");
  if (html) return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  return msg.snippet ?? "";
}

function header(msg: GmailMessage, name: string): string {
  return msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

class ReconnectRequired extends Error {}

async function gmail(key: string, path: string, init?: RequestInit): Promise<Response> {
  const res = await callAsAppUser({
    gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey: key, connectorId: GMAIL_CONNECTOR_ID,
    path, requiredScopes: GMAIL_READ_SCOPES, ...(init ? { init } : {}),
  });
  if (await appUserReconnectRequired(res)) throw new ReconnectRequired();
  if (!res.ok) {
    const body = await res.text();
    console.error(`Gmail request failed [${res.status}]: ${body}`);
    throw new Error(`Gmail request failed (${res.status})`);
  }
  return res;
}

/** Fetches full messages in one Gmail batch request and parses the multipart reply. */
async function fetchMessages(key: string, ids: string[]): Promise<GmailMessage[]> {
  if (!ids.length) return [];
  const boundary = `batch_${crypto.randomUUID()}`;
  const body = ids.map((id) =>
    `--${boundary}\r\nContent-Type: application/http\r\nContent-ID: <${id}>\r\n\r\nGET /gmail/v1/users/me/messages/${id}?format=full\r\n`,
  ).join("") + `--${boundary}--`;
  const res = await gmail(key, "/batch/gmail/v1", {
    method: "POST", headers: { "Content-Type": `multipart/mixed; boundary=${boundary}` }, body,
  });
  const type = res.headers.get("content-type") ?? "";
  const match = /boundary="?([^";]+)"?/.exec(type);
  if (!type.startsWith("multipart/mixed") || !match?.[1]) throw new Error("Unexpected Gmail batch response");
  const text = await res.text();
  const out: GmailMessage[] = [];
  for (const part of text.split(`--${match[1]}`)) {
    const http = part.indexOf("HTTP/");
    if (http < 0) continue;
    const inner = part.slice(http);
    const status = Number(/^HTTP\/[\d.]+ (\d{3})/.exec(inner)?.[1] ?? 0);
    const sep = inner.search(/\r?\n\r?\n/);
    const json = sep >= 0 ? inner.slice(sep).trim() : "";
    if (status < 200 || status >= 300) {
      console.error(`Gmail batch part failed [${status}]: ${json.slice(0, 300)}`);
      continue;
    }
    try { out.push(JSON.parse(json) as GmailMessage); } catch { console.error("Gmail batch part was not JSON"); }
  }
  return out;
}

interface Extraction { projectChoice: number | null; items: { kind: RequirementKind; title: string; summary: string; quote: string }[] }

async function extract(subject: string, text: string, candidates: OwnedProject[]): Promise<Extraction> {
  const { streamResponse } = await import("@lovable.dev/ai-gateway");
  const projectList = candidates.map((p, i) => `${i}: ${p.name}${p.description ? ` — ${p.description.slice(0, 200)}` : ""}`).join("\n");
  const stream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    reasoning: { effort: "low" },
    instructions:
      "You read emails a client sent to a software agency and list what the project team must act on or know. " +
      "Only use the newest message; ignore quoted earlier replies, signatures and disclaimers. " +
      "Each item: kind (feature = new functionality, bug = something broken, feedback = opinion on delivered work, change = alter existing work, question = needs an answer), " +
      "a short imperative title, a one or two sentence summary, and the exact supporting quote from the email. " +
      "Return no items for greetings, scheduling, invoices or thank-you notes. " +
      "project_choice: when several projects are listed, the index of the one the email is clearly about, otherwise -1.",
    input: `Projects:\n${projectList}\n\nSubject: ${subject}\n\nEmail:\n${text.slice(0, MAX_BODY_CHARS)}`,
    text: {
      format: {
        type: "json_schema",
        name: "client_requirements",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["project_choice", "items"],
          properties: {
            project_choice: { type: "integer" },
            items: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["kind", "title", "summary", "quote"],
                properties: {
                  kind: { type: "string", enum: [...REQUIREMENT_KINDS] },
                  title: { type: "string" },
                  summary: { type: "string" },
                  quote: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  });
  let out = "";
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") out += event.delta;
  }
  const parsed = JSON.parse(out) as { project_choice: number; items: Extraction["items"] };
  return {
    projectChoice: candidates.length > 1 && parsed.project_choice >= 0 ? parsed.project_choice : null,
    items: parsed.items.filter((i) => REQUIREMENT_KINDS.includes(i.kind) && i.title.trim()).map((i) => ({ ...i, title: i.title.trim().slice(0, 300) })),
  };
}

/** Reads the user's Gmail for new mail from their projects' client addresses and files requirements. */
export async function syncClientEmailsForUser(userId: string, onlyProjectId?: string): Promise<SyncResult> {
  const conn = await getConnectionForUser(userId, GMAIL_CONNECTOR_ID);
  if (!conn) return { status: "not_connected", processed: 0, created: 0 };
  if (conn.reconnectRequired) return { status: "reconnect_required", processed: 0, created: 0 };
  const projects = await ownedProjects(userId, onlyProjectId);
  if (!projects.length) return { status: "ok", processed: 0, created: 0 };
  const db = await admin();
  const projectIds = projects.map((p) => p.id);
  const startedAt = new Date().toISOString();
  const setWatch = (patch: { last_checked_at?: string; last_error: string | null }) =>
    db.from("client_email_watch").upsert(projectIds.map((id) => ({ project_id: id, ...patch, updated_at: startedAt })), { onConflict: "project_id" });

  try {
    const { data: watch } = await db.from("client_email_watch").select("project_id, last_checked_at").in("project_id", projectIds);
    const checked = projectIds.map((id) => watch?.find((w) => w.project_id === id)?.last_checked_at ?? null);
    const oldest = checked.includes(null) ? null : new Date(Math.min(...checked.map((c) => new Date(c as string).getTime())) - 60 * 60 * 1000);
    const senders = [...new Set(projects.flatMap((p) => p.emails))];
    const q = encodeURIComponent(buildGmailQuery(senders, oldest));
    const list = (await (await gmail(conn.key, `/gmail/v1/users/me/messages?maxResults=${MAX_MESSAGES_PER_RUN}&q=${q}`)).json()) as { messages?: { id: string }[] };
    const ids = (list.messages ?? []).map((m) => m.id);
    if (!ids.length) { await setWatch({ last_checked_at: startedAt, last_error: null }); return { status: "ok", processed: 0, created: 0 }; }

    const { data: seen } = await db.from("client_requirement_sources").select("project_id, gmail_message_id").in("gmail_message_id", ids);
    const messages = await fetchMessages(conn.key, ids);
    let processed = 0, created = 0;
    for (const msg of messages) {
      if (msg.labelIds?.includes("DRAFT")) continue;
      const from = senderAddress(header(msg, "From"));
      const candidates = projects.filter((p) => p.emails.includes(from) && !seen?.some((s) => s.project_id === p.id && s.gmail_message_id === msg.id));
      if (!candidates.length) continue;
      const subject = header(msg, "Subject");
      const text = messageText(msg);
      const result = await extract(subject, text, candidates);
      const targets = pickTargets(candidates.map((c) => c.id), result.projectChoice);
      const groupKeys = result.items.map(() => crypto.randomUUID());
      for (const projectId of targets.projectIds) {
        const { data: source, error: sErr } = await db.from("client_requirement_sources").upsert({
          project_id: projectId, gmail_message_id: msg.id, gmail_thread_id: msg.threadId ?? null, from_email: from,
          subject: subject || null, received_at: new Date(Number(msg.internalDate ?? Date.now())).toISOString(),
          excerpt: text.trim().slice(0, 2000),
        }, { onConflict: "project_id,gmail_message_id", ignoreDuplicates: true }).select("id").maybeSingle();
        if (sErr) throw sErr;
        if (!source || !result.items.length) continue;
        const { error: rErr } = await db.from("client_requirements").insert(result.items.map((item, i) => ({
          project_id: projectId, source_id: source.id, group_key: groupKeys[i] ?? crypto.randomUUID(), kind: item.kind,
          title: item.title, summary: item.summary, quote: item.quote, needs_sorting: targets.needsSorting,
        })));
        if (rErr) throw rErr;
        created += result.items.length;
      }
      processed += 1;
    }
    await setWatch({ last_checked_at: startedAt, last_error: null });
    return { status: "ok", processed, created };
  } catch (err) {
    if (err instanceof ReconnectRequired) {
      await markReconnectRequired(userId, GMAIL_CONNECTOR_ID);
      await setWatch({ last_error: "Gmail needs to be reconnected" });
      return { status: "reconnect_required", processed: 0, created: 0 };
    }
    console.error("Client email sync failed", err);
    await setWatch({ last_error: "Could not check emails. It will try again next hour." });
    return { status: "error", processed: 0, created: 0, error: "Could not check emails right now" };
  }
}

/** Project owner's user id, used when a workspace owner presses Check now on someone else's project. */
export async function projectOwnerUserId(projectId: string): Promise<string | null> {
  const db = await admin();
  const { data } = await db.from("projects").select("created_by, project_owner_membership_id").eq("id", projectId).maybeSingle();
  if (!data) return null;
  if (data.project_owner_membership_id) {
    const { data: m } = await db.from("organization_memberships").select("user_id").eq("id", data.project_owner_membership_id).maybeSingle();
    return m?.user_id ?? null;
  }
  return data.created_by;
}
