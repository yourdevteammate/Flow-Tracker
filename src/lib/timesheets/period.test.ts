import { describe, expect, it } from "vitest";
import { periodFor } from "./period";

describe("periodFor", () => {
  it("half-month: 1st–15th", () => {
    expect(periodFor("2026-12-07", "semi_monthly")).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect(periodFor("2026-12-15", "semi_monthly")).toEqual({ start: "2026-12-01", end: "2026-12-15" });
  });
  it("half-month: 16th–month end, February included", () => {
    expect(periodFor("2026-12-16", "semi_monthly")).toEqual({ start: "2026-12-16", end: "2026-12-31" });
    expect(periodFor("2026-02-20", "semi_monthly")).toEqual({ start: "2026-02-16", end: "2026-02-28" });
    expect(periodFor("2028-02-29", "semi_monthly")).toEqual({ start: "2028-02-16", end: "2028-02-29" });
  });
  it("monthly covers the calendar month", () => {
    expect(periodFor("2026-04-30", "monthly")).toEqual({ start: "2026-04-01", end: "2026-04-30" });
  });
  it("weekly starts on the workspace week start", () => {
    expect(periodFor("2026-12-09", "weekly", 1)).toEqual({ start: "2026-12-07", end: "2026-12-13" });
  });
});
