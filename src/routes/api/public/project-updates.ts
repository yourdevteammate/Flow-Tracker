import { createFileRoute } from "@tanstack/react-router";
import { MAX_BODY_BYTES, parseInboundUpdate, sha256Hex } from "@/lib/project-updates/payload";

/**
 * Inbound project updates from external systems (e.g. Jill's dashboard).
 * Auth: per-workspace API key (Bearer), stored hashed. Idempotent on external_id.
 * Contract: .lovable/plan/project-updates-with-live-feed-inbound-endpoint-and-mimas-id-2026-12-02.md
 */
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/project-updates")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const key = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        if (!key.startsWith("ftk_") || key.length > 200) return json(401, { error: "unauthorized" });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const keyHash = await sha256Hex(key);
        const log = (status: number, error: string, externalId: string | null) =>
          supabaseAdmin.rpc("service_log_inbound", { p_key_hash: keyHash, p_status: status, p_error: error, p_external_id: externalId as string });

        const { data: keyRow } = await supabaseAdmin.from("workspace_api_keys").select("id")
          .eq("key_hash", keyHash).is("revoked_at", null).maybeSingle();
        if (!keyRow) {
          await log(401, "unauthorized", null);
          return json(401, { error: "unauthorized" });
        }

        const text = await request.text();
        if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
          await log(413, "payload_too_large", null);
          return json(413, { error: "payload_too_large" });
        }
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          await log(400, "invalid_json", null);
          return json(400, { error: "invalid_payload", details: [{ field: "(body)", message: "Body must be JSON" }] });
        }
        const parsed = parseInboundUpdate(raw);
        if (!parsed.ok) {
          const ext = raw && typeof raw === "object" && "external_id" in raw ? String((raw as Record<string, unknown>)["external_id"]).slice(0, 200) : null;
          await log(400, "invalid_payload", ext);
          return json(400, { error: "invalid_payload", details: parsed.details });
        }

        const { data, error } = await supabaseAdmin.rpc("service_ingest_project_update", {
          p_key_hash: keyHash,
          p_payload: parsed.value as never,
        });
        if (error || !data) {
          console.error("[project-updates] ingest failed", error?.message);
          await log(500, "internal_error", parsed.value.external_id);
          return json(500, { error: "internal_error" });
        }
        const r = data as { code: number; status: string; update_id?: string; unmatched_id?: string; reason?: string };
        if (r.code === 401) return json(401, { error: "unauthorized" });
        if (r.code === 429) return json(429, { error: "rate_limited" });
        const { code, ...body } = r;
        return json(code, body);
      },
    },
  },
});
