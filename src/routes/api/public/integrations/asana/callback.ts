import { createFileRoute } from "@tanstack/react-router";

/**
 * Asana redirects the admin back here after they approve the app. The tenant
 * comes from our signed `state`, never from anything Asana sends.
 */
export const Route = createFileRoute("/api/public/integrations/asana/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const back = (message: string, ok = false) =>
          new Response(null, {
            status: 302,
            headers: {
              Location: `/integrations?asana=${ok ? "connected" : "error"}&message=${encodeURIComponent(message)}`,
            },
          });

        const error = url.searchParams.get("error");
        if (error) return back(error);

        const { decodeState } = await import("@/lib/integrations/asana/state.server");
        const state = decodeState(url.searchParams.get("state"));
        if (!state) return back("The Asana sign-in link expired. Please try again.");

        const code = url.searchParams.get("code");
        if (!code) return back("Asana did not return an authorization code.");

        try {
          const { exchangeCode } = await import("@/lib/integrations/asana/client.server");
          const redirect =
            process.env["ASANA_REDIRECT_URI"] ??
            new URL("/api/public/integrations/asana/callback", request.url).toString();
          const credentials = await exchangeCode(code, redirect);

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error: rpcError } = await supabaseAdmin.rpc("service_connect_integration", {
            p_organization_id: state.organizationId,
            p_workspace_id: state.workspaceId,
            p_provider: "asana",
            p_membership_id: state.membershipId,
            p_config: { account: credentials.account } as never,
            p_credentials: {
              accessToken: credentials.accessToken,
              refreshToken: credentials.refreshToken,
              expiresAt: credentials.expiresAt,
            } as never,
          } as never);
          if (rpcError) return back(rpcError.message);

          return back("Asana connected", true);
        } catch (err) {
          return back(err instanceof Error ? err.message : "Could not connect Asana");
        }
      },
    },
  },
});
