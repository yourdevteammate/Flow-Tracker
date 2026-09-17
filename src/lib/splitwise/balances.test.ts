import { describe, expect, it } from "bun:test";
import {
  computeBalances,
  equalShares,
  overallBalances,
  percentShares,
  type SettlementRow,
  type SharedExpenseRow,
} from "./api";

function expense(
  id: string,
  paidBy: string,
  amount: number,
  shares: [string, number][],
): SharedExpenseRow {
  return {
    id,
    organizationId: "org",
    workspaceId: "ws",
    title: id,
    note: null,
    amount,
    currency: "USD",
    date: "2026-01-01",
    paidByMembershipId: paidBy,
    createdByMembershipId: paidBy,
    splitMethod: "equal",
    createdAt: "2026-01-01",
    shares: shares.map(([membershipId, share], i) => ({
      id: `${id}-${i}`,
      membershipId,
      amount: share,
      percent: null,
    })),
  };
}

function settlement(from: string, to: string, amount: number): SettlementRow {
  return {
    id: `${from}-${to}-${amount}`,
    organizationId: "org",
    workspaceId: "ws",
    fromMembershipId: from,
    toMembershipId: to,
    amount,
    date: "2026-01-02",
    note: null,
    createdByMembershipId: from,
  };
}

describe("equalShares", () => {
  it("splits evenly", () => {
    expect(equalShares(3000, 3)).toEqual([1000, 1000, 1000]);
  });

  it("always adds up to the total", () => {
    const parts = equalShares(100, 3);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
    expect(parts).toEqual([33.34, 33.33, 33.33]);
  });
});

describe("percentShares", () => {
  it("applies percentages and absorbs rounding", () => {
    expect(percentShares(1000, [20, 80])).toEqual([200, 800]);
    const parts = percentShares(100, [33.333, 33.333, 33.334]);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
  });
});

describe("computeBalances", () => {
  const e = expense("e1", "A", 3000, [
    ["A", 1000],
    ["B", 1000],
    ["C", 1000],
  ]);

  it("shows what A is owed", () => {
    const r = computeBalances("A", [e], []);
    expect(r.totalOwedToMe).toBe(2000);
    expect(r.totalOwedByMe).toBe(0);
    expect(r.net).toBe(2000);
    expect(r.owedToMe.map((p) => p.membershipId).sort()).toEqual(["B", "C"]);
  });

  it("shows what B owes", () => {
    const r = computeBalances("B", [e], []);
    expect(r.totalOwedByMe).toBe(1000);
    expect(r.net).toBe(-1000);
    expect(r.owedByMe[0]?.membershipId).toBe("A");
  });

  it("nets debts in both directions", () => {
    const back = expense("e2", "B", 600, [
      ["A", 300],
      ["B", 300],
    ]);
    const r = computeBalances("A", [e, back], []);
    // B owes A 1000, A owes B 300 -> B owes A 700
    expect(r.owedToMe.find((p) => p.membershipId === "B")?.amount).toBe(700);
  });

  it("reduces the balance when a payment is recorded", () => {
    const r = computeBalances("A", [e], [settlement("B", "A", 1000)]);
    expect(r.totalOwedToMe).toBe(1000);
    expect(r.owedToMe.map((p) => p.membershipId)).toEqual(["C"]);
  });
});

describe("overallBalances", () => {
  it("sums to zero across everyone", () => {
    const e = expense("e1", "A", 3000, [
      ["A", 1000],
      ["B", 1000],
      ["C", 1000],
    ]);
    const totals = overallBalances([e], [settlement("B", "A", 500)]);
    expect(totals.get("A")).toBe(1500);
    expect(totals.get("B")).toBe(-500);
    expect(totals.get("C")).toBe(-1000);
    expect([...totals.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(0, 2);
  });
});
