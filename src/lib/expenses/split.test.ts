import { describe, expect, test } from "bun:test";
import { shareAmounts } from "./api";

describe("expense splitting", () => {
  test("splits equally without losing cents", () => {
    const parts = shareAmounts(100, [100 / 3, 100 / 3, 100 / 3]);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
    expect(parts).toEqual([33.34, 33.33, 33.33]);
  });

  test("respects percentages", () => {
    expect(shareAmounts(1000, [20, 80])).toEqual([200, 800]);
  });

  test("keeps the whole amount on a single share", () => {
    expect(shareAmounts(249.99, [100])).toEqual([249.99]);
  });
});
