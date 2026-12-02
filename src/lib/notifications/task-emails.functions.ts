import { personName } from "@/lib/people/display-name";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Emails people newly assigned to a task by someone else. Never emails the assigner. */
export const notifyTaskAssignees = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ taskId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Caller must be able to see the task (RLS).
    const { data: task } = await supabase
      .from("tasks")
      .select("id, title, due_date, project_id, organization_id, source_type, projects(name)")
      .eq("id", data.taskId)
      .maybeSingle();
    if (!task) return { sent: 0 };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assignedEmail, sendEmail } = await import("./email.server");

    const [{ data: me }, { data: profile }] = await Promise.all([
      supabaseAdmin.from("organization_memberships").select("id")
        .eq("organization_id", task.organization_id).eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("profiles").select("full_name, display_name, email").eq("id", userId).maybeSingle(),
    ]);
    const assigner = personName(profile, "A teammate");

    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: assignees } = await supabaseAdmin
      .from("task_assignees")
      .select("organization_membership_id, assigned_at")
      .eq("task_id", task.id)
      .gte("assigned_at", since);

    const targets = (assignees ?? [])
      .map((a) => a.organization_membership_id)
      .filter((id) => id !== me?.id);
    let sent = 0;
    for (const membershipId of targets) {
      const { error: claimErr } = await supabaseAdmin.from("task_email_notifications" as never)
        .insert({ task_id: task.id, organization_membership_id: membershipId, kind: "assigned" } as never);
      if (claimErr) continue; // already notified
      const { data: m } = await supabaseAdmin.from("organization_memberships")
        .select("user_id, status").eq("id", membershipId).maybeSingle();
      if (!m || m.status !== "active") continue;
      const { data: p } = await supabaseAdmin.from("profiles").select("email").eq("id", m.user_id).maybeSingle();
      if (!p?.email) continue;
      try {
        const project = task.projects as { name?: string } | null;
        const e = assignedEmail({
          title: task.title, projectName: project?.name ?? "a project", projectId: task.project_id,
          dueDate: task.due_date, assigner,
        });
        await sendEmail(p.email, e.subject, e.html);
        sent++;
      } catch (err) {
        console.error("assignment email failed", err);
        await supabaseAdmin.from("task_email_notifications" as never).delete()
          .eq("task_id", task.id).eq("organization_membership_id", membershipId).eq("kind", "assigned");
      }
    }
    return { sent };
  });

/** Opportunistic reminder run while anyone uses the app (backs up the scheduled route). */
export const runDueReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { processDueReminders } = await import("./email.server");
    return processDueReminders();
  });
