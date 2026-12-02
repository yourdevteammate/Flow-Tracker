import { describe, expect, it } from "vitest";
import { firstPaymentDate, suggestionState } from "./suggestions";

describe("Stripe start-date suggestions", () => {
  it("uses the earliest successful, non-refunded charge", () => {
    expect(firstPaymentDate([
      { paidDate: "2026-01-05", paid: false, status: "failed", refunded: false },
      { paidDate: "2026-01-10", paid: true, status: "succeeded", refunded: true },
      { paidDate: "2026-02-01", paid: true, status: "succeeded", refunded: false },
      { paidDate: "2026-03-01", paid: true, status: "succeeded", refunded: false },
    ])).toBe("2026-02-01");
  });
  it("manual start date always wins", () => {
    expect(suggestionState({ excluded: false, source: "manual", suggested: "2026-02-01", current: "2026-05-01" })).toBe("manual");
  });
  it("exception projects are excluded", () => {
    expect(suggestionState({ excluded: true, source: null, suggested: "2026-02-01", current: null })).toBe("excluded");
  });
  it("suggests only, never applied until accepted", () => {
    expect(suggestionState({ excluded: false, source: null, suggested: "2026-02-01", current: null })).toBe("suggest");
    expect(suggestionState({ excluded: false, source: "stripe", suggested: "2026-02-01", current: "2026-02-01" })).toBe("applied");
  });
});
