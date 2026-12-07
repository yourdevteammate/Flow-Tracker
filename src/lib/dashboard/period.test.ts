import { describe, expect, it } from "vitest";
import { periodRange } from "./period";

const now = new Date(2026, 11, 9, 15); // Wed Dec 9 2026

describe("periodRange", () => {
  it("today and yesterday", () => {
    expect(periodRange("today", now)).toEqual({ from: "2026-12-09", to: "2026-12-09" });
    expect(periodRange("yesterday", now)).toEqual({ from: "2026-12-08", to: "2026-12-08" });
  });
  it("weeks start Monday", () => {
    expect(periodRange("this_week", now)).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(periodRange("last_week", now)).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });
  it("months", () => {
    expect(periodRange("this_month", now)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("last_month", now)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });
});

import { shiftedPeriodRange } from "./period";
describe("shiftedPeriodRange", () => {
  it("moves by the period's own unit", () => {
    expect(shiftedPeriodRange("today", -1, now)).toEqual({ from: "2026-12-08", to: "2026-12-08" });
    expect(shiftedPeriodRange("this_week", 1, now)).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(shiftedPeriodRange("this_month", -2, now)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });
});
