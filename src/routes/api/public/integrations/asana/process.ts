import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

/**
 * Queue worker. Called frequently by the scheduler with the shared
 * ASANA_CRON_SECRET; it claims a bounded batch of queued sync jobs and
 * processes them. Does no work when the queue is empty.
 */
export const Route = createFileRoute("/api/public/integrations/asana/process")({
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

        const { processQueue } = await import("@/lib/integrations/asana/queue.server");
        const result = await processQueue();
        return Response.json(result);
      },
    },
  },
});
