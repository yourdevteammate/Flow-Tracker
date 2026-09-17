import { createFileRoute } from "@tanstack/react-router";

/**
 * Asana event receiver, one URL per connection.
 *
 * Two kinds of request arrive here:
 *  1. The handshake, carrying `X-Hook-Secret`. We store the secret for this
 *     connection and echo the header back — that is what activates the
 *     subscription.
 *  2. Events, carrying `X-Hook-Signature`. Nothing is read or written before
 *     that signature verifies against a stored secret.
 *
 * The handler never syncs inline; it only enqueues a job.
 */
export const Route = createFileRoute("/api/public/integrations/asana/webhook/$connectionId")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const connectionId = params.connectionId;
        if (!/^[0-9a-f-]{36}$/i.test(connectionId)) {
          return new Response("Not found", { status: 404 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: connection } = await supabaseAdmin
          .from("integration_connections")
          .select("id, provider, status")
          .eq("id", connectionId)
          .is("deleted_at", null)
          .maybeSingle();
        const conn = connection as { provider: string; status: string } | null;
        if (!conn || conn.provider !== "asana") {
          return new Response("Not found", { status: 404 });
        }

        const handshake = request.headers.get("x-hook-secret");
        if (handshake) {
          const { rememberWebhookSecret } = await import(
            "@/lib/integrations/asana/credentials.server"
          );
          await rememberWebhookSecret(connectionId, handshake);
          return new Response(null, { status: 200, headers: { "X-Hook-Secret": handshake } });
        }

        const rawBody = await request.text();
        const { verifyAgainstStoredSecrets } = await import(
          "@/lib/integrations/asana/webhooks.server"
        );
        const valid = await verifyAgainstStoredSecrets(
          connectionId,
          rawBody,
          request.headers.get("x-hook-signature"),
        );
        if (!valid) return new Response("Invalid signature", { status: 401 });

        if (conn.status === "disconnected") return new Response("ok");

        let targets: string[] = [];
        try {
          const payload = JSON.parse(rawBody) as {
            events?: Array<{ resource?: { gid?: string } }>;
          };
          targets = (payload.events ?? [])
            .map((e) => e.resource?.gid)
            .filter((gid): gid is string => Boolean(gid))
            .slice(0, 100);
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const { enqueueJobIfIdle, processQueue } = await import(
          "@/lib/integrations/asana/queue.server"
        );
        await enqueueJobIfIdle(connectionId, "webhook", targets);
        // No scheduler runs on this database, so the receiver drives the worker
        // itself. Bounded to one job; failures are recorded on the job row.
        try {
          await processQueue(1);
        } catch (err) {
          console.error("[asana webhook] worker run failed", err);
        }
        return new Response("ok");
      },
    },
  },
});
