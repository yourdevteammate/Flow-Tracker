import { createFileRoute, Link } from "@tanstack/react-router";
import { Apple, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title: "Download Flow Tracker for Mac and Windows" },
      { name: "description", content: "Track time from your menu bar or system tray with the Flow Tracker desktop app." },
      { property: "og:title", content: "Download Flow Tracker for Mac and Windows" },
      { property: "og:description", content: "Track time from your menu bar or system tray with the Flow Tracker desktop app." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DownloadPage,
});

function DownloadPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 p-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Flow Tracker for desktop</h1>
        <p className="text-sm text-muted-foreground">
          Everything from the web app, plus a timer in your menu bar or system tray, a shortcut to start and stop it
          from anywhere, a reminder when you step away, and notifications for client requests.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button asChild size="lg" className="gap-2">
          <a href="/api/public/desktop/download/mac"><Apple className="h-4 w-4" /> Download for Mac</a>
        </Button>
        <Button asChild size="lg" variant="outline" className="gap-2">
          <a href="/api/public/desktop/download/windows"><Monitor className="h-4 w-4" /> Download for Windows</a>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        macOS 11 or later (Apple silicon and Intel) · Windows 10 or 11. Sign in with your usual account.{" "}
        <Link to="/dashboard" className="underline">Back to Flow Tracker</Link>
      </p>
    </main>
  );
}
