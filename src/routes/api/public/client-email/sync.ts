import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

/** Hourly job: an external scheduler POSTs here with x-cron-secret = CRON_SECRET. */
export const Route = createFileRoute("/api/public/client-email/sync")({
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
        const { listConnectedUsers } = await import("@/lib/appUserConnections.server");
        const { syncClientEmailsForUser } = await import("@/lib/client-requirements/sync.server");
        const users = await listConnectedUsers("google_mail");
        let created = 0, failed = 0;
        for (const userId of users) {
          const r = await syncClientEmailsForUser(userId);
          created += r.created;
          if (r.status === "error") failed += 1;
        }
        const { runScheduledStatusDrafts } = await import("@/lib/status-emails/status-emails.server");
        const drafts = await runScheduledStatusDrafts().catch((err: unknown) => {
          console.error("Status drafts failed", err);
          return { created: 0, failed: 1 };
        });
        // Safety net for the in-house sync: send anything still waiting.
        const { deliverPending } = await import("@/lib/inhouse-sync/deliver.server");
        const syncDeliveries = await deliverPending({ limit: 25 }).catch((err: unknown) => {
          console.error("In-house sync delivery failed", err);
          return { claimed: 0, delivered: 0, failed: 0 };
        });
        return Response.json({ users: users.length, created, failed, statusDrafts: drafts, syncDeliveries });
      },
    },
  },
});
