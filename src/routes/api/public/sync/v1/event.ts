import { createFileRoute } from "@tanstack/react-router";
import { MAX_SYNC_BODY_BYTES, parseInboundSync } from "@/lib/inhouse-sync/contract";
import { sha256Hex } from "@/lib/project-updates/payload";

/**
 * Inbound half of the two-way sync: the in-house platform reports a project or
 * task change. Auth: per-workspace API key (Bearer), stored hashed. All writes
 * happen in one database call that also stops the change being echoed back.
 */
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/sync/v1/event")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const key = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        if (!key.startsWith("ftk_") || key.length > 200) return json(401, { error: "unauthorized" });

        const text = await request.text();
        if (new TextEncoder().encode(text).length > MAX_SYNC_BODY_BYTES) return json(413, { error: "payload_too_large" });
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          return json(400, { error: "invalid_payload", details: [{ field: "(body)", message: "Body must be JSON" }] });
        }
        const parsed = parseInboundSync(raw);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const keyHash = await sha256Hex(key);
        if (!parsed.ok) {
          const { data: keyRow } = await supabaseAdmin.from("workspace_api_keys").select("id")
            .eq("key_hash", keyHash).is("revoked_at", null).maybeSingle();
          if (!keyRow) return json(401, { error: "unauthorized" });
          return json(400, { error: "invalid_payload", details: parsed.details });
        }

        const { data, error } = await supabaseAdmin.rpc("service_apply_inhouse_event", {
          p_key_hash: keyHash, p_payload: parsed.value as never,
        } as never);
        if (error || !data) {
          console.error("[inhouse-sync] apply failed", error?.message);
          return json(500, { error: "internal_error" });
        }
        const { code, ...body } = data as unknown as { code: number; status: string } & Record<string, unknown>;
        if (code === 401) return json(401, { error: "unauthorized" });
        return json(code, body);
      },
    },
  },
});
