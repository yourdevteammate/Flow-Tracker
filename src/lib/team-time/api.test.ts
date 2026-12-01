import { describe, expect, it } from "vitest";
import { dashboardCellAction } from "./api";
describe("dashboard member day access", () => {
  it("another member always opens read-only rather than the viewer time form", () => {
    expect(dashboardCellAction("manager-1", "member-2")).toBe("read-only");
  });
  it("the viewer own cell keeps the personal flow", () => {
    expect(dashboardCellAction("member-1", "member-1")).toBe("personal");
  });
  it("unresolved identity cannot open the personal form", () => {
    expect(dashboardCellAction(null, "member-1")).toBe("read-only");
  });
});
