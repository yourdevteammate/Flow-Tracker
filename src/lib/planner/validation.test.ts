import { describe, expect, it } from "vitest";
import { validatePlannerAssignment } from "./validation";

describe("planner assignment validation", () => {
  it("requires end date on or after start date", () => {
    expect(validatePlannerAssignment("2026-12-02", "2026-12-01", 4).valid).toBe(false);
    expect(validatePlannerAssignment("2026-12-02", "2026-12-02", 4).valid).toBe(true);
  });
  it("requires positive numeric hours", () => {
    for (const hours of ["", "no", "NaN", "Infinity", -1, 0]) {
      expect(validatePlannerAssignment("2026-12-01", "2026-12-02", hours).valid).toBe(false);
    }
    expect(validatePlannerAssignment("2026-12-01", "2026-12-02", 0.25).valid).toBe(true);
  });
  it("limits planned time to 24 hours per day", () => {
    expect(validatePlannerAssignment("2026-12-01", "2026-12-02", 24).valid).toBe(true);
    expect(validatePlannerAssignment("2026-12-01", "2026-12-02", 24.01).valid).toBe(false);
  });
  it("requires real calendar dates", () => {
    expect(validatePlannerAssignment("2026-02-30", "2026-12-02", 4).valid).toBe(false);
    expect(validatePlannerAssignment("", "2026-12-02", 4).valid).toBe(false);
  });
});