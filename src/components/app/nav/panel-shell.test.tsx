// @vitest-environment jsdom
import { act, useState } from "react";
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

/**
 * Mirrors the real shell wiring: the panel is open because a rail icon was
 * selected (not pinned), and the panel's own click handler closes it.
 */
async function renderTeamPanel(initialUrl: string, pinned: boolean) {
  const section = NAV_SECTIONS.find((candidate) => candidate.key === "team");
  if (!section) throw new Error("Team nav section is missing");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  function Shell() {
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const [selected, setSelected] = useState<string | null>("team");
    const panelVisible = pinned || selected !== null;
    return (
      <>
        {panelVisible ? (
          <NavPanel
            section={section}
            pathname={pathname}
            onClose={() => setSelected(null)}
            hasWorkspace
            onNavigate={() => {
              if (!pinned) setSelected(null);
            }}
          />
        ) : null}
        <Outlet />
      </>
    );
  }
  const rootRoute = createRootRoute({ component: Shell });
  const teamTime = createRoute({ getParentRoute: () => rootRoute, path: "/team/time", component: () => null });
  const people = createRoute({ getParentRoute: () => rootRoute, path: "/team", component: () => null });
  const routeTree = rootRoute.addChildren([teamTime, people]);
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

describe("sidebar links with the shell's close-on-click wiring", () => {
  it("still opens People when the panel closes itself on click", async () => {
    const { container, router } = await renderTeamPanel("/team/time", false);
    await click(container, 'a[href="/team"]');
    expect(router.state.location.pathname).toBe("/team");
  });
});
