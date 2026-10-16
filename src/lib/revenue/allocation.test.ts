import { describe, expect, it } from "vitest";
import { allocateByPercent, allocateByWeight, equalPercents, percentTotal } from "./allocation";

describe("revenue allocation", () => {
  it("equal percents add to 100", () => {
    expect(percentTotal(equalPercents(3))).toBe(100);
    expect(equalPercents(1)).toEqual([100]);
  });
  it("percent allocation keeps every cent", () => {
    const parts = allocateByPercent(100, equalPercents(3));
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
    expect(allocateByPercent(1000, [40, 60])).toEqual([400, 600]);
  });
  it("hours allocation splits by weight", () => {
    const res = allocateByWeight(900, new Map([["a", 3600], ["b", 7200], ["c", 0]]));
    expect(res.map((r) => r.amount)).toEqual([300, 600]);
  });
  it("no hours means no people shares", () => {
    expect(allocateByWeight(100, new Map())).toEqual([]);
  });
});
