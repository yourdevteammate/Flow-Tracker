// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "../shell";

const CLIENT_ID = "client-1";
const PROJECT_ID = "project-1";

vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ role: "owner", has: () => true, canCreateProject: true }),
}));
vi.mock("@/lib/auth/organization-context", () => ({
  useOrganization: () => ({
    activeOrganization: { id: "org-1", name: "AI Teammates", default_currency: "USD" },
    activeOrganizationMembership: { id: "mem-1" },
    activeWorkspace: { id: "ws-1", name: "Main Workspace", currency: "USD" },
    activeRole: "owner",
    workspaces: [{ id: "ws-1", name: "Main Workspace" }],
    hasOrganization: true,
    isLoading: false,
    error: null,
    refresh: vi.fn(),
    switchWorkspace: vi.fn(),
  }),
}));
vi.mock("@/components/app/workspace", () => ({
  useHydrated: () => true,
  useTick: () => undefined,
  useIdentity: () => ({
    userId: "user-1",
    membershipId: "mem-1",
    organizationId: "org-1",
    workspaceId: "ws-1",
    role: "owner",
    name: "Test Person",
    email: "test@example.com",
  }),
  useWorkspace: () => ({
    me: null,
    identity: {},
    perms: { role: "owner", has: () => true },
    settings: { apps: { clients: true, invoices: true, expenses: true, timecards: true, timeoff: true, planner: true } },
    workspace: { id: "ws-1", name: "Main Workspace", currency: "USD" },
    currency: "USD",
    isLoading: false,
    error: null,
  }),
}));
vi.mock("@/components/app/global-timer", () => ({ GlobalTimer: () => null }));
vi.mock("@/lib/clients/api", () => ({
  fetchClients: vi.fn(async () => [{ id: CLIENT_ID, name: "Charles", status: "active" }]),
}));
vi.mock("@/lib/projects/api", () => ({
  fetchProjects: vi.fn(async () => [
    {
      id: PROJECT_ID,
      name: "Alpine Recruiting Engine",
      status: "open",
      color: null,
      favorite: true,
      project_type: "client",
      client_id: CLIENT_ID,
    },
  ]),
}));
vi.mock("@/lib/projects/use-project-health", () => ({ useProjectHealth: () => ({ data: undefined }) }));

const PATHS = [
  "/dashboard",
  "/my-tasks",
  "/time",
  "/team/progress",
  "/team/time",
  "/team/approvals",
  "/team",
  "/teams",
  "/planner",
  "/projects",
  "/projects/$id",
  "/clients",
  "/clients/$id",
  "/reports",
  "/expenses",
  "/invoices",
  "/splitwise",
  "/revenue",
  "/finance/costs",
  "/finance/statements",
  "/integrations",
  "/settings",
  "/billing",
];

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.unstubAllGlobals();
});

async function renderShell(initialUrl: string, preference?: unknown) {
  if (preference !== undefined) {
    window.localStorage.setItem("chronoly.nav.v1", JSON.stringify(preference));
  }
  const rootRoute = createRootRoute({ component: () => <AppShell><Outlet /></AppShell> });
  const children = PATHS.map((path) => createRoute({ getParentRoute: () => rootRoute, path, component: () => null }));
  const routeTree = rootRoute.addChildren(children);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [initialUrl] }) });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>,
    ),
  );
  cleanups.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, router };
}

async function click(container: HTMLElement, selector: string) {
  const el = container.querySelector(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

const where = (router: { state: { location: { pathname: string; hash: string; search: unknown } } }) =>
  `${router.state.location.pathname}${router.state.location.hash ? `#${router.state.location.hash}` : ""}${
    JSON.stringify(router.state.location.search) === "{}" ? "" : `?${new URLSearchParams(router.state.location.search as Record<string, string>)}`
  }`;

describe("the real shell's second sidebar", () => {
  it("opens each Team page from the panel", async () => {
    const { container, router } = await renderShell("/dashboard");
    await click(container, 'button[aria-label="Team"]');
    const expected: Array<[string, string]> = [
      ['a[href="/team"]', "/team"],
      ['a[href="/team/progress"]', "/team/progress"],
      ['a[href="/teams"]', "/teams"],
      ['a[href="/planner"]', "/planner"],
      ['a[href="/team/approvals"]', "/team/approvals"],
      ['a[href="/team/time"]', "/team/time"],
    ];
    for (const [selector, target] of expected) {
      await click(container, selector);
      expect(where(router)).toBe(target);
    }
  });

  it("opens project and client names from the Home panel", async () => {
    const { container, router } = await renderShell("/dashboard");
    await settle();
    await click(container, `a[href="/clients/${CLIENT_ID}"]`);
    expect(where(router)).toBe(`/clients/${CLIENT_ID}`);
    await settle();
    await click(container, `a[href="/projects/${PROJECT_ID}"]`);
    expect(where(router)).toBe(`/projects/${PROJECT_ID}`);
  });

  it("opens a category link from the Home panel", async () => {
    const { container, router } = await renderShell("/dashboard");
    await settle();
    await click(container, 'a[href="/projects?category=internal"]');
    expect(where(router)).toBe("/projects?category=internal");
  });

  it("still navigates when the panel is open but unpinned", async () => {
    const { container, router } = await renderShell(
      "/dashboard",
      { section: "home", pinned: false, railCollapsed: false },
    );
    await click(container, 'button[aria-label="Team"]');
    await click(container, 'a[href="/team"]');
    expect(where(router)).toBe("/team");
  });
});
