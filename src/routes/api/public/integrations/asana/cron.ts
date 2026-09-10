import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

/**
 * Reconciliation safety net. Webhooks carry the normal flow; this hourly call
 * only queues a job for each connected Asana connection so anything a missed
 * event dropped still gets picked up. It never syncs inline, and it skips a
 * connection that already has work waiting.
 */
export const Route = createFileRoute("/api/public/integrations/asana/cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["ASANA_CRON_SECRET"];
        if (!secret) return new Response("Not configured", { status: 503 });

        const provided = request.headers.get("x-cron-secret") ?? "";
        const a = Buffer.from(provided);
        const b = Buffer.from(secret);
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          return new Response("Unauthorized", { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { enqueueJobIfIdle } = await import("@/lib/integrations/asana/queue.server");

        const { data, error } = await supabaseAdmin
          .from("integration_connections")
          .select("id")
          .eq("provider", "asana")
          .eq("status", "connected")
          .is("deleted_at", null)
          .limit(100);
        if (error) return new Response(error.message, { status: 500 });

        let queued = 0;
        const errors: Array<{ connectionId: string; error: string }> = [];
        for (const row of data ?? []) {
          const connectionId = (row as { id: string }).id;
          try {
            if (await enqueueJobIfIdle(connectionId, "scheduled")) queued += 1;
          } catch (err) {
            errors.push({
              connectionId,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        return Response.json({ connections: (data ?? []).length, queued, errors });
      },
    },
  },
});
