import { appUserReconnectRequired, callAsAppUser } from "@/integrations/lovable/appUserConnector";
import { getConnectionForUser, markReconnectRequired } from "@/lib/appUserConnections.server";
import { GATEWAY_BASE_URL, GMAIL_CONNECTOR_ID } from "@/lib/gmail/constants";
import { automaticDraftDue, isCadence, periodStart, type StatusEmailCadence } from "./logic";

const SEND_SCOPES = ["https://www.googleapis.com/auth/gmail.send"];

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

interface Activity {
  tasks: { id: string; title: string; description: string | null; completed_at: string }[];
  updates: { id: string; body: string; occurred_at: string }[];
}

async function activitySince(projectId: string, since: Date): Promise<Activity> {
  const db = await admin();
  const [t, u] = await Promise.all([
    db.from("tasks").select("id, title, description, completed_at").eq("project_id", projectId).is("deleted_at", null)
      .eq("status", "completed").gt("completed_at", since.toISOString()).order("completed_at").limit(60),
    db.from("project_updates").select("id, body, occurred_at").eq("project_id", projectId)
      .gt("occurred_at", since.toISOString()).order("occurred_at").limit(40),
  ]);
  if (t.error) throw t.error;
  if (u.error) throw u.error;
  return { tasks: (t.data ?? []) as Activity["tasks"], updates: u.data ?? [] };
}

async function lastSentAt(projectId: string): Promise<Date | null> {
  const db = await admin();
  const { data } = await db.from("client_status_emails").select("sent_at").eq("project_id", projectId).eq("status", "sent")
    .order("sent_at", { ascending: false }).limit(1).maybeSingle();
  return data?.sent_at ? new Date(data.sent_at) : null;
}

async function writeEmail(project: { name: string; clientName: string | null }, a: Activity): Promise<{ subject: string; body: string }> {
  const { streamResponse } = await import("@lovable.dev/ai-gateway");
  const lines = [
    ...a.tasks.map((t) => `- Completed: ${t.title}${t.description ? ` — ${t.description.slice(0, 400)}` : ""}`),
    ...a.updates.map((u) => `- Team update (${u.occurred_at.slice(0, 10)}): ${u.body.slice(0, 800)}`),
  ].join("\n");
  const stream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    reasoning: { effort: "low" },
    instructions:
      "You write a short, friendly project status email from a software agency to its non-technical client. " +
      "Translate technical work into plain outcomes the client cares about; never mention code, frameworks, databases, ticket numbers, internal names, hours, rates or costs. " +
      "Structure: one-line greeting, a short summary of where the project stands, a few highlights of what was finished, what is in progress if the updates say so, and a warm close. " +
      "Do not invent work that is not in the list. Do not sign with a name; end with 'Best regards,'. Plain text only, paragraphs separated by blank lines, highlights as lines starting with '- '.",
    input: `Project: ${project.name}${project.clientName ? `\nClient: ${project.clientName}` : ""}\n\nActivity since the last update:\n${lines || "(none)"}`,
    text: {
      format: {
        type: "json_schema", name: "status_email", strict: true,
        schema: { type: "object", additionalProperties: false, required: ["subject", "body"],
          properties: { subject: { type: "string" }, body: { type: "string" } } },
      },
    },
  });
  let out = "";
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") out += ev.delta;
  }
  const parsed = JSON.parse(out) as { subject: string; body: string };
  return { subject: parsed.subject.trim(), body: parsed.body.trim() };
}

async function worthSending(projectName: string, a: Activity): Promise<{ worth: boolean; reason: string }> {
  const { streamResponse } = await import("@lovable.dev/ai-gateway");
  const lines = [
    ...a.tasks.map((t) => `- Completed: ${t.title}${t.description ? ` — ${t.description.slice(0, 300)}` : ""}`),
    ...a.updates.map((u) => `- Team update: ${u.body.slice(0, 500)}`),
  ].join("\n");
  const stream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    reasoning: { effort: "low" },
    instructions:
      "You decide whether a software agency has enough news to send its client a status email today. " +
      "Say yes when a client-visible feature or milestone is finished, or a meaningful amount of work is done. " +
      "Say no for small internal chores, minor fixes alone, or work still in progress with nothing to show. " +
      "reason: one short plain-language sentence for the project owner (e.g. 'Login and dashboard features finished').",
    input: `Project: ${projectName}\n\nActivity since the last client email:\n${lines}`,
    text: { format: { type: "json_schema", name: "send_decision", strict: true, schema: {
      type: "object", additionalProperties: false, required: ["worth_sending", "reason"],
      properties: { worth_sending: { type: "boolean" }, reason: { type: "string" } } } } },
  });
  let out = "";
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") out += ev.delta;
  }
  const parsed = JSON.parse(out) as { worth_sending: boolean; reason: string };
  return { worth: parsed.worth_sending, reason: parsed.reason.trim().slice(0, 300) };
}

export async function generateStatusDraft(projectId: string, trigger: "manual" | "daily_ai" | "schedule", userId: string | null) {
  const db = await admin();
  const { data: p, error } = await db.from("projects").select("name, client_id").eq("id", projectId).single();
  if (error) throw error;
  let clientName: string | null = null;
  if (p.client_id) {
    const { data: c } = await db.from("clients").select("name").eq("id", p.client_id).maybeSingle();
    clientName = c?.name ?? null;
  }
  const now = new Date();
  const since = periodStart(await lastSentAt(projectId), now);
  const activity = await activitySince(projectId, since);
  if (trigger !== "manual" && !activity.tasks.length && !activity.updates.length) return null;
  let reason: string | null = null;
  if (trigger === "daily_ai") {
    const decision = await worthSending(p.name, activity);
    await db.from("client_status_email_settings").upsert({ project_id: projectId, last_ai_check_at: now.toISOString() }, { onConflict: "project_id" });
    if (!decision.worth) return null;
    reason = decision.reason;
  }
  const { subject, body } = await writeEmail({ name: p.name, clientName }, activity);
  const { data: emails } = await db.from("project_client_emails").select("email").eq("project_id", projectId);
  const row = {
    project_id: projectId, status: "draft", trigger, subject, body_text: body,
    recipients: (emails ?? []).map((e) => e.email),
    period_start: since.toISOString(), period_end: now.toISOString(),
    source_task_ids: activity.tasks.map((t) => t.id), source_update_ids: activity.updates.map((u) => u.id),
    generated_by: userId, reason,
  };
  // Automatic drafts refresh the open automatic draft instead of stacking.
  if (trigger !== "manual") {
    const { data: open } = await db.from("client_status_emails").select("id").eq("project_id", projectId)
      .eq("status", "draft").neq("trigger", "manual").limit(1).maybeSingle();
    if (open) {
      const { error: uErr } = await db.from("client_status_emails").update({ ...row, created_at: now.toISOString() }).eq("id", open.id);
      if (uErr) throw uErr;
      return open.id;
    }
  }
  const { data: ins, error: iErr } = await db.from("client_status_emails").insert(row).select("id").single();
  if (iErr) throw iErr;
  return ins.id;
}

/** Hourly: create automatic drafts that are due. Never sends anything. */
export async function runScheduledStatusDrafts(): Promise<{ created: number; failed: number }> {
  const db = await admin();
  const { data: settings, error } = await db.from("client_status_email_settings").select("project_id, cadence, weekdays, last_ai_check_at");
  if (error) throw error;
  const configured = new Map((settings ?? []).map((s) => [s.project_id, s]));
  // Projects with client emails but no settings row use the default (daily AI check).
  const { data: withEmails } = await db.from("project_client_emails").select("project_id");
  const ids = new Set([...(withEmails ?? []).map((r) => r.project_id), ...configured.keys()]);
  const now = new Date();
  let created = 0, failed = 0;
  for (const projectId of ids) {
    const s = configured.get(projectId);
    const cadence: StatusEmailCadence = s && isCadence(s.cadence) ? s.cadence : "daily_ai";
    if (cadence === "off") continue;
    try {
      const { data: last } = await db.from("client_status_emails").select("created_at, sent_at").eq("project_id", projectId)
        .neq("status", "discarded").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const since = periodStart(await lastSentAt(projectId), now);
      const a = await activitySince(projectId, since);
      const latest = (xs: string[]) => (xs.length ? new Date(xs.sort().at(-1) ?? xs[0] ?? "") : null);
      const due = automaticDraftDue({
        cadence, weekdays: s?.weekdays ?? [1], now,
        lastGeneratedAt: last ? new Date(last.created_at) : null,
        latestCompletedAt: latest(a.tasks.map((t) => t.completed_at)),
        lastAiCheckAt: s?.last_ai_check_at ? new Date(s.last_ai_check_at) : null,
        latestActivityAt: latest([...a.tasks.map((t) => t.completed_at), ...a.updates.map((u) => u.occurred_at)]),
      });
      if (!due) continue;
      if (await generateStatusDraft(projectId, cadence === "daily_ai" ? "daily_ai" : "schedule", null)) created += 1;
    } catch (err) {
      failed += 1;
      console.error("Status draft failed", projectId, err);
    }
  }
  return { created, failed };
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const header = (v: string) => (/^[\x00-\x7F]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildRawEmail(to: string[], subject: string, text: string): string {
  if (/[\r\n]/.test(subject) || to.some((t) => /[\r\n,]/.test(t))) throw new Error("Invalid header");
  const boundary = crypto.randomUUID();
  const html = text.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("\r\n");
  const email = [
    `To: ${to.join(", ")}`, `Subject: ${header(subject)}`, "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`, "",
    `--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "", text,
    `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "", html, `--${boundary}--`,
  ].join("\r\n");
  return b64(email).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export type SendResult = { status: "sent" } | { status: "not_connected" } | { status: "reconnect_required" };

export async function sendStatusEmail(emailId: string, userId: string): Promise<SendResult> {
  const db = await admin();
  const { data: e, error } = await db.from("client_status_emails").select("*").eq("id", emailId).single();
  if (error) throw error;
  if (e.status !== "draft") throw new Error("This email is no longer a draft");
  const conn = await getConnectionForUser(userId, GMAIL_CONNECTOR_ID);
  if (!conn) return { status: "not_connected" };
  const res = await callAsAppUser({
    gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey: conn.key, connectorId: GMAIL_CONNECTOR_ID,
    path: "/gmail/v1/users/me/messages/send", requiredScopes: SEND_SCOPES,
    init: { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw: buildRawEmail(e.recipients, e.subject, e.body_text) }) },
  });
  if (await appUserReconnectRequired(res)) {
    await markReconnectRequired(userId, GMAIL_CONNECTOR_ID);
    return { status: "reconnect_required" };
  }
  if (!res.ok) {
    const body = await res.text();
    console.error(`Gmail send failed [${res.status}]: ${body}`);
    throw new Error(`Gmail could not send the email (${res.status})`);
  }
  const sent = (await res.json()) as { id?: string };
  const { error: uErr } = await db.from("client_status_emails").update({
    status: "sent", sent_by: userId, sent_at: new Date().toISOString(), gmail_message_id: sent.id ?? null,
  }).eq("id", emailId);
  if (uErr) throw uErr;
  return { status: "sent" };
}
