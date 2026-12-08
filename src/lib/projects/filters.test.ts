import { describe, expect, it } from "vitest";
import { countActiveProjectFilters, defaultProjectFilters } from "./filters";

describe("project filter defaults", () => {
  it("opens with no filters applied", () => {
    const defaults = defaultProjectFilters("ws-1");
    expect(countActiveProjectFilters(defaults, "ws-1")).toBe(0);
  });

  it("never restores a health filter", () => {
    expect(defaultProjectFilters("ws-1").health).toBe("all");
  });

  it("counts a health filter once it is chosen", () => {
    const filters = { ...defaultProjectFilters("ws-1"), health: "overdue" as const };
    expect(countActiveProjectFilters(filters, "ws-1")).toBe(1);
  });

  it("counts every filter changed from the default", () => {
    const filters = {
      ...defaultProjectFilters("ws-1"),
      teamId: "team-1",
      favorites: true,
      mine: true,
    };
    expect(countActiveProjectFilters(filters, "ws-1")).toBe(3);
  });

  it("treats the current workspace as the default, not a filter", () => {
    expect(countActiveProjectFilters(defaultProjectFilters("ws-1"), "ws-1")).toBe(0);
    expect(
      countActiveProjectFilters({ ...defaultProjectFilters("ws-1"), workspaceId: "all" }, "ws-1"),
    ).toBe(1);
  });

  it("shows no filters for someone with no workspace yet", () => {
    expect(countActiveProjectFilters(defaultProjectFilters(null), null)).toBe(0);
  });
});
