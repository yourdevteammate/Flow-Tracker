import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

/**
 * Safety net for outgoing sync: a scheduler POSTs here with x-cron-secret =
 * CRON_SECRET to send anything still waiting (retries, or changes made while
 * nobody had the app open). Edits made in the app are sent straight away.
 */
export const Route = createFileRoute("/api/public/sync/v1/deliver")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["CRON_SECRET"];
        if (!secret) return new Response("Not configured", { status: 503 });
        const a = Buffer.from(request.headers.get("x-cron-secret") ?? "");
        const b = Buffer.from(secret);
        if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Unauthorized", { status: 401 });
        const { deliverPending } = await import("@/lib/inhouse-sync/deliver.server");
        return Response.json(await deliverPending({ limit: 25 }));
      },
    },
  },
});
