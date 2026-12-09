import { createFileRoute } from "@tanstack/react-router";
import { updaterManifest } from "@/lib/desktop/releases.server";

// Public, read-only: the desktop app's updater reads the signed release manifest here.
export const Route = createFileRoute("/api/public/desktop/latest")({
  server: {
    handlers: {
      GET: async () => {
        const manifest = await updaterManifest().catch(() => null);
        if (!manifest) return new Response(null, { status: 204 });
        return Response.json(manifest, { headers: { "Cache-Control": "public, max-age=300" } });
      },
    },
  },
});
