import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RoutePending } from "./components/app/route-pending";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Fetch the page's code as soon as a link is hovered/focused so the click
    // itself is instant instead of waiting on a lazy chunk.
    defaultPreload: "intent",
    defaultPreloadDelay: 30,
    // Never leave a blank screen while a page is being prepared.
    defaultPendingComponent: RoutePending,
    defaultPendingMs: 120,
    defaultPendingMinMs: 0,
  });

  return router;
};

