import { createFileRoute } from "@tanstack/react-router";
import { releaseAssetDownload } from "@/lib/desktop/releases.server";

// Public, read-only: exchanges a GitHub release asset ID for its short-lived download URL.
export const Route = createFileRoute("/api/public/desktop/asset/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^\d+$/.test(params.id)) return new Response("Unknown release file", { status: 404 });
        const repo = process.env["DESKTOP_RELEASES_REPO"]?.trim();
        const lovableApiKey = process.env["LOVABLE_API_KEY"];
        const connectionApiKey = process.env["GITHUB_API_KEY"];
        if (!repo || !lovableApiKey || !connectionApiKey) {
          return new Response("The desktop app isn't available to download yet.", { status: 404 });
        }
        try {
          const response = await releaseAssetDownload(Number(params.id), {
            repo,
            lovableApiKey,
            connectionApiKey,
            origin: new URL(request.url).origin,
          });
          if (!response) return new Response("Unknown release file", { status: 404 });
          return response;
        } catch (error) {
          return new Response(error instanceof Error ? error.message : "GitHub asset download failed", { status: 502 });
        }
      },
    },
  },
});
