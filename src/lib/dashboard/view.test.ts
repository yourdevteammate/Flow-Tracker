import { describe, expect, it } from "vitest";
import { dashboardView, isDashboardView, personalProjectScope } from "./view";

describe("dashboard access", () => {
  it("owners can open Company", () => expect(dashboardView("owner", "company")).toBe("company"));
  it("owners can open their personal view", () =>
    expect(dashboardView("owner", "my-work")).toBe("my-work"));
  it.each(["manager", "member", "guest", "admin", null])(
    "%s cannot unlock Company with a saved preference",
    (role) => {
      expect(dashboardView(role, "company")).toBe("my-work");
    },
  );
  it("ignores invalid stored choices", () => {
    expect(isDashboardView("team")).toBe(false);
    expect(isDashboardView("company")).toBe(true);
  });
  it("personal projects filter to the signed-in project membership", () => {
    expect(personalProjectScope("member-1")).toEqual({ membershipId: "member-1", onlyMine: true });
  });
});
