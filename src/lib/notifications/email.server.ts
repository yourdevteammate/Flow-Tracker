const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const FROM = "Flowtracker <notifications@flowtracker.live>";
const APP_URL = "https://flowtracker.live";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(date: string | null): string | null {
  if (!date) return null;
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const resendKey = process.env["RESEND_API_KEY"];
  if (!lovableKey || !resendKey) throw new Error("Email sending is not configured");
  const res = await fetch(`${GATEWAY_URL}/emails`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": resendKey,
    },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Resend send failed [${res.status}]: ${body}`);
    throw new Error(`Email send failed [${res.status}]: ${body}`);
  }
}

function layout(heading: string, lines: string[], projectId: string): string {
  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#78716c;margin:0 0 16px">Flowtracker</p>
<h1 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 16px">${heading}</h1>
${lines.map((l) => `<p style="font-size:15px;line-height:1.5;margin:0 0 8px">${l}</p>`).join("")}
<p style="margin:24px 0"><a href="${APP_URL}/projects/${esc(projectId)}" style="background:#1c1917;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-size:14px">Open task</a></p>
</div></body></html>`;
}

export function assignedEmail(p: { title: string; projectName: string; projectId: string; dueDate: string | null; assigner: string }) {
  const due = formatDate(p.dueDate);
  return {
    subject: `${p.assigner} assigned you: ${p.title}`,
    html: layout(
      esc(p.title),
      [
        `<strong>${esc(p.assigner)}</strong> assigned you a task in <strong>${esc(p.projectName)}</strong>.`,
        ...(due ? [`Due ${esc(due)}`] : []),
      ],
      p.projectId,
    ),
  };
}

export function reminderEmail(p: { title: string; projectName: string; projectId: string; dueDate: string; kind: "due_24h" | "due_today" }) {
  const today = p.kind === "due_today";
  return {
    subject: today ? `Due today: ${p.title}` : `Due tomorrow: ${p.title}`,
    html: layout(
      esc(p.title),
      [
        `This task in <strong>${esc(p.projectName)}</strong> is due ${today ? "today" : "tomorrow"} (${esc(formatDate(p.dueDate) ?? p.dueDate)}).`,
        "A quick reminder to get it finished.",
      ],
      p.projectId,
    ),
  };
}

/** Sends any due-date reminders not yet sent. Idempotent via the email log's unique index. */
export async function processDueReminders(): Promise<{ sent: number; failed: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("pending_task_due_reminders" as never, { p_limit: 100 } as never);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{
    task_id: string; organization_membership_id: string; kind: "due_24h" | "due_today"; due_date: string;
    title: string; project_id: string; project_name: string; email: string;
  }>;
  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    // Claim first so parallel runs never double-send.
    const { error: claimErr } = await supabaseAdmin.from("task_email_notifications" as never).insert({
      task_id: r.task_id, organization_membership_id: r.organization_membership_id, kind: r.kind, due_date: r.due_date,
    } as never);
    if (claimErr) continue;
    try {
      const e = reminderEmail({ title: r.title, projectName: r.project_name, projectId: r.project_id, dueDate: r.due_date, kind: r.kind });
      await sendEmail(r.email, e.subject, e.html);
      sent++;
    } catch (err) {
      failed++;
      console.error("reminder failed", err);
      await supabaseAdmin.from("task_email_notifications" as never).delete()
        .eq("task_id", r.task_id).eq("organization_membership_id", r.organization_membership_id)
        .eq("kind", r.kind).eq("due_date", r.due_date);
    }
  }
  return { sent, failed };
}
