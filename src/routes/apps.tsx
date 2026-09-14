import { createFileRoute, redirect } from "@tanstack/react-router";

/** Legacy deep link retained for bookmarks; features now live in Settings. */
export const Route = createFileRoute("/apps")({
  head: () => ({
    meta: [
      { title: "Features — Timeflow settings" },
      { name: "description", content: "Manage optional Timeflow features in organization settings." },
      { property: "og:title", content: "Features — Timeflow settings" },
      { property: "og:description", content: "Manage optional Timeflow features in organization settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/settings", hash: "features", replace: true });
  },
});