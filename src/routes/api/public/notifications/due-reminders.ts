import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

export const Route = createFileRoute("/api/public/notifications/due-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["CRON_SECRET"];
        if (!secret) return new Response("Not configured", { status: 503 });
        const a = Buffer.from(request.headers.get("x-cron-secret") ?? "");
        const b = Buffer.from(secret);
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          return new Response("Unauthorized", { status: 401 });
        }
        const { processDueReminders } = await import("@/lib/notifications/email.server");
        return Response.json(await processDueReminders());
      },
    },
  },
});
