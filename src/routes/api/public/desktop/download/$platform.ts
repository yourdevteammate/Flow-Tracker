import { createFileRoute } from "@tanstack/react-router";
import { installerUrl } from "@/lib/desktop/releases.server";

// Public, read-only: redirects to the newest installer for the platform.
export const Route = createFileRoute("/api/public/desktop/download/$platform")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const platform = params.platform === "mac" || params.platform === "windows" ? params.platform : null;
        if (!platform) return new Response("Unknown platform", { status: 404 });
        const url = await installerUrl(platform).catch(() => null);
        if (!url) return new Response("The desktop app isn't available to download yet.", { status: 404 });
        return Response.redirect(url, 302);
      },
    },
  },
});
