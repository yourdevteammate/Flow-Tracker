import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

/**
 * Hourly Asana refresh. Called by an external scheduler with the shared
 * ASANA_CRON_SECRET; there is no user session here, so every connection is
 * scoped explicitly by its own row.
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
        const { runAsanaSync } = await import("@/lib/integrations/asana/sync.server");

        const { data, error } = await supabaseAdmin
          .from("integration_connections")
          .select("id")
          .eq("provider", "asana")
          .eq("status", "connected")
          .is("deleted_at", null)
          .limit(100);
        if (error) return new Response(error.message, { status: 500 });

        const results: Array<{ connectionId: string; status: string; error?: string }> = [];
        for (const row of data ?? []) {
          const connectionId = (row as { id: string }).id;
          try {
            const result = await runAsanaSync(connectionId, null);
            results.push({ connectionId, status: result.status });
          } catch (err) {
            results.push({
              connectionId,
              status: "failed",
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        return Response.json({ synced: results.length, results });
      },
    },
  },
});
