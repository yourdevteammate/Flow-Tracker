import { describe, expect, it } from "vitest";
import { allocationAmounts, dedupeKey, mapRows, parseAmount, parseCsv, parseStatementDate, validateAllocations } from "./csv";

describe("card statement CSV", () => {
  it("parses quoted cells", () => {
    expect(parseCsv('Date,Desc,Amount\n2026-03-01,"AWS, Inc",12.50\n')).toEqual([["Date", "Desc", "Amount"], ["2026-03-01", "AWS, Inc", "12.50"]]);
  });
  it("parses dates per format and rejects impossible ones", () => {
    expect(parseStatementDate("03/04/2026", "MDY")).toBe("2026-03-04");
    expect(parseStatementDate("03/04/2026", "DMY")).toBe("2026-04-03");
    expect(parseStatementDate("2026-02-30", "YMD")).toBeNull();
  });
  it("parses amounts", () => {
    expect(parseAmount("$1,234.50")).toBe(1234.5);
    expect(parseAmount("(12.00)")).toBe(-12);
    expect(parseAmount("abc")).toBeNull();
  });
  it("dedupe key ignores case and spacing in description", () => {
    expect(dedupeKey({ date: "2026-03-01", amount: 12.5, description: "  AWS   Inc " })).toBe(dedupeKey({ date: "2026-03-01", amount: 12.5, description: "aws inc" }));
    expect(dedupeKey({ date: "2026-03-01", amount: 12.5, description: "aws" })).not.toBe(dedupeKey({ date: "2026-03-02", amount: 12.5, description: "aws" }));
  });
  it("maps rows, flips sign and counts in-file duplicates", () => {
    const t = parseCsv("d,desc,amt\n2026-03-01,Figma,-15\n2026-03-01,figma,-15\nbad,x,1\n");
    const r = mapRows(t, { date: 0, description: 1, amount: 2, vendor: null, currency: null, dateFormat: "YMD", sign: "negative_is_charge", hasHeader: true });
    expect(r.rows.map((x) => x.amount)).toEqual([15, 15]);
    expect(r.inFileDuplicates).toBe(1);
    expect(r.errors).toEqual([{ line: 4, message: "Unreadable date" }]);
  });
  it("splits must total 100% and each needs a target", () => {
    expect(validateAllocations([{ clientId: "a", projectId: null, percent: 60 }, { clientId: "b", projectId: null, percent: 40 }])).toBeNull();
    expect(validateAllocations([{ clientId: "a", projectId: null, percent: 60 }])).toMatch(/100%/);
    expect(validateAllocations([{ clientId: null, projectId: null, percent: 100 }])).toMatch(/client or a project/);
  });
  it("split amounts add up exactly", () => {
    const parts = allocationAmounts(100, [33.33, 33.33, 33.34]);
    expect(parts).toEqual([33.33, 33.33, 33.34]);
    expect(allocationAmounts(10, [33.33, 66.67]).reduce((a, b) => a + b, 0)).toBeCloseTo(10, 2);
  });
});
