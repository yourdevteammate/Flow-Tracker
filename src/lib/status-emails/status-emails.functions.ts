import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeRecipients, normalizeWeekdays, STATUS_EMAIL_CADENCES } from "./logic";

type Ctx = { supabase: { rpc: (fn: "can_review_client_requirements", args: { p_project_id: string }) => PromiseLike<{ data: unknown; error: { message: string } | null }> } };

async function assertReviewer(context: Ctx, projectId: string) {
  const { data, error } = await context.supabase.rpc("can_review_client_requirements", { p_project_id: projectId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the project owner or workspace owner can manage client emails");
}

async function emailProject(id: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("client_status_emails").select("project_id").eq("id", id).single();
  if (error) throw new Error("Email not found");
  return data.project_id;
}

export const generateStatusEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertReviewer(context, data.projectId);
    const { generateStatusDraft } = await import("./status-emails.server");
    const id = await generateStatusDraft(data.projectId, "manual", context.userId);
    return { id };
  });

export const saveStatusEmailDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid(), subject: z.string().trim().min(1).max(300), body: z.string().trim().min(1).max(20000),
    recipients: z.array(z.string()).max(10),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertReviewer(context, await emailProject(data.id));
    const r = normalizeRecipients(data.recipients);
    if (r.error) throw new Error(r.error);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("client_status_emails")
      .update({ subject: data.subject, body_text: data.body, recipients: r.emails }).eq("id", data.id).eq("status", "draft");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const discardStatusEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertReviewer(context, await emailProject(data.id));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("client_status_emails").update({ status: "discarded" }).eq("id", data.id).eq("status", "draft");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const sendStatusEmailNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertReviewer(context, await emailProject(data.id));
    const { sendStatusEmail } = await import("./status-emails.server");
    return sendStatusEmail(data.id, context.userId);
  });

export const saveStatusEmailSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    projectId: z.string().uuid(), cadence: z.enum(STATUS_EMAIL_CADENCES), weekdays: z.array(z.number().int()).max(7),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertReviewer(context, data.projectId);
    const w = normalizeWeekdays(data.cadence, data.weekdays);
    if (w.error) throw new Error(w.error);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("client_status_email_settings")
      .upsert({ project_id: data.projectId, cadence: data.cadence, weekdays: w.days }, { onConflict: "project_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
