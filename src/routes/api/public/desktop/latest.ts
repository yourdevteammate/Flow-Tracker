import { createFileRoute } from "@tanstack/react-router";
import { updaterManifest } from "@/lib/desktop/releases.server";

// Public, read-only: the desktop app's updater reads the signed release manifest here.
export const Route = createFileRoute("/api/public/desktop/latest")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const repo = process.env["DESKTOP_RELEASES_REPO"]?.trim();
        const lovableApiKey = process.env["LOVABLE_API_KEY"];
        const connectionApiKey = process.env["GITHUB_API_KEY"];
        if (!repo || !lovableApiKey || !connectionApiKey) return new Response(null, { status: 204 });
        try {
          const manifest = await updaterManifest({
            repo,
            lovableApiKey,
            connectionApiKey,
            origin: new URL(request.url).origin,
          });
          if (!manifest) return new Response(null, { status: 204 });
          return Response.json(manifest, { headers: { "Cache-Control": "public, max-age=300" } });
        } catch (error) {
          return new Response(error instanceof Error ? error.message : "GitHub release lookup failed", { status: 502 });
        }
      },
    },
  },
});
