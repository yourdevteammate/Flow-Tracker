// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NavPanel } from "./panel";
import { NAV_SECTIONS } from "./nav-config";

vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ has: () => false }) }));
vi.mock("@/lib/clients/api", () => ({ fetchClients: vi.fn() }));
vi.mock("@/lib/projects/api", () => ({ fetchProjects: vi.fn() }));
vi.mock("@/lib/projects/use-project-health", () => ({ useProjectHealth: () => ({ data: undefined }) }));
vi.mock("@/components/app/workspace", () => ({ useIdentity: () => ({}) }));

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.unstubAllGlobals();
});

async function renderTeamPanel(initialUrl: string) {
  const section = NAV_SECTIONS.find((candidate) => candidate.key === "team");
  if (!section) throw new Error("Team nav section is missing");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  function Shell() {
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    return (
      <>
        <NavPanel section={section} pathname={pathname} onClose={vi.fn()} hasWorkspace />
        <Outlet />
      </>
    );
  }
  const rootRoute = createRootRoute({ component: Shell });
  const teamTime = createRoute({ getParentRoute: () => rootRoute, path: "/team/time", component: () => null });
  const people = createRoute({ getParentRoute: () => rootRoute, path: "/team", component: () => null });
  const approvals = createRoute({ getParentRoute: () => rootRoute, path: "/team/approvals", component: () => null });
  const routeTree = rootRoute.addChildren([teamTime, approvals, people]);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [initialUrl] }) });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<RouterProvider router={router} />));
  cleanups.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, router };
}

async function click(container: HTMLElement, selector: string) {
  const link = container.querySelector(selector);
  if (!link) throw new Error(`Missing link ${selector}`);
  await act(async () => {
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
}

describe("sidebar page links", () => {
  it("opens People from Team Time", async () => {
    const { container, router } = await renderTeamPanel("/team/approvals");
    await click(container, 'a[href="/team"]');
    expect(router.state.location.pathname).toBe("/team");
    expect(router.state.location.hash).toBe("");
  });

  it("opens Timesheet Approvals from Team Time", async () => {
    const { container, router } = await renderTeamPanel("/team/time");
    await click(container, 'a[href="/team/approvals"]');
    expect(router.state.location.pathname).toBe("/team/approvals");
  });

  it("returns from Timesheet Approvals to the main Team Time view", async () => {
    const { container, router } = await renderTeamPanel("/team/approvals");
    await click(container, 'a[href="/team/time"]');
    expect(router.state.location.pathname).toBe("/team/time");
    expect(router.state.location.hash).toBe("");
  });
});
