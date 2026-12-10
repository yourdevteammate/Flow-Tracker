import { createFileRoute } from "@tanstack/react-router";
import { installerUrl } from "@/lib/desktop/releases.server";

// Public, read-only: redirects to the newest installer for the platform.
export const Route = createFileRoute("/api/public/desktop/download/$platform")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const platform = params.platform === "mac" || params.platform === "windows" ? params.platform : null;
        if (!platform) return new Response("Unknown platform", { status: 404 });
        const repo = process.env["DESKTOP_RELEASES_REPO"]?.trim();
        const lovableApiKey = process.env["LOVABLE_API_KEY"];
        const connectionApiKey = process.env["GITHUB_API_KEY"];
        if (!repo || !lovableApiKey || !connectionApiKey) {
          return new Response("The desktop app isn't available to download yet.", { status: 404 });
        }
        try {
          const url = await installerUrl(platform, {
            repo,
            lovableApiKey,
            connectionApiKey,
            origin: new URL(request.url).origin,
          });
          if (!url) return new Response("The desktop app isn't available to download yet.", { status: 404 });
          return Response.redirect(url, 302);
        } catch (error) {
          return new Response(error instanceof Error ? error.message : "GitHub release lookup failed", { status: 502 });
        }
      },
    },
  },
});
