// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NewTaskAssigneePicker } from "./task-assignee-picker";

vi.mock("@/components/app/workspace", () => ({ useIdentity: () => ({ membershipId: "self" }) }));
vi.mock("@/components/app/common", () => ({ UserAvatar: () => null }));
vi.mock("@/lib/tasks/api", () => ({ setTaskAssignees: vi.fn() }));
vi.mock("@/lib/projects/api", () => ({
  addProjectMembers: vi.fn(),
  fetchProjectMembers: async () => [
    { membershipId: "self", name: "Same Name", email: "self@example.invalid" },
    { membershipId: "other", name: "Same Name", email: "other@example.invalid" },
  ],
  fetchEligibleProjectMembers: async () => [],
}));

let container: HTMLDivElement;
let root: Root;
const onChange = vi.fn();

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  onChange.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}><NewTaskAssigneePicker projectId="project" organizationId="org" workspaceId="workspace" selected={[]} canManageMembers onChange={onChange} /></QueryClientProvider>);
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  const trigger = container.querySelector('button[aria-label="Assign the new task"]');
  if (!trigger) throw new Error("Missing picker trigger");
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("assignee command selection", () => {
  it("arrows and Enter choose exactly one person, including duplicate display names", async () => {
    const input = document.querySelector('input[cmdk-input]');
    if (!input) throw new Error("Missing command input");
    const options = Array.from(document.querySelectorAll('[role="option"]'));
    expect(options.map((option) => option.getAttribute("data-value"))).toEqual(["me", "user-other"]);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(document.querySelectorAll('[role="option"][data-selected="true"]')).toHaveLength(1);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(["other"]);
    onChange.mockClear();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(["self"]);
  });

  it("mouse clicks select only the intended membership", async () => {
    const other = document.querySelector('[data-value="user-other"]');
    const me = document.querySelector('[data-value="me"]');
    if (!other || !me) throw new Error("Missing people options");
    await act(async () => other.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(["other"]);
    onChange.mockClear();
    await act(async () => me.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(["self"]);
  });
});