import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { allocateLabor, type AllocationInput } from "./api";

const rates: AllocationInput["rates"] = [
  { membershipId: "alice", monthlyRate: 6000, currency: "USD", effectiveFrom: "2026-01-01", effectiveTo: null },
  { membershipId: "bob", monthlyRate: 4000, currency: "USD", effectiveFrom: "2026-01-01", effectiveTo: "2026-03-31" },
  { membershipId: "bob", monthlyRate: 5000, currency: "USD", effectiveFrom: "2026-04-01", effectiveTo: null },
  { membershipId: "cara", monthlyRate: 5000, currency: "USD", effectiveFrom: "2026-01-01", effectiveTo: null },
];
const march = "2026-03-01";
const hours: AllocationInput["hours"] = [
  { membershipId: "alice", projectId: "P1", month: march, hours: 100 },
  { membershipId: "alice", projectId: "P2", month: march, hours: 60 },
  { membershipId: "alice", projectId: "INT", month: march, hours: 40 },
  { membershipId: "bob", projectId: "P1", month: march, hours: 80 },
];
const tech = [
  { projectId: "P1", month: march, amount: 500 },
  { projectId: "P2", month: march, amount: 250 },
];

describe("monthly project cost formula", () => {
  it("matches the worked example", () => {
    const r = allocateLabor({ rates, hours, tech, currency: "USD" });
    expect(r.get(`P1|${march}`)).toEqual({ labor: 7000, tech: 500, total: 7500 });
    expect(r.get(`P2|${march}`)).toEqual({ labor: 1800, tech: 250, total: 2050 });
    expect(r.get(`INT|${march}`)).toEqual({ labor: 1200, tech: 0, total: 1200 });
    const labor = [...r.values()].reduce((a, c) => a + c.labor, 0);
    expect(labor).toBe(10000); // Alice 6,000 + Bob 4,000 fully allocated; Cara 0h allocates nothing
  });
  it("applies a mid-year rate change from its effective month", () => {
    const r = allocateLabor({
      rates,
      hours: [{ membershipId: "bob", projectId: "P1", month: "2026-04-01", hours: 80 }],
      tech: [],
      currency: "USD",
    });
    expect(r.get("P1|2026-04-01")!.labor).toBe(5000);
  });
  it("a member with no hours allocates no cost", () => {
    const r = allocateLabor({ rates, hours: [], tech: [], currency: "USD" });
    expect(r.size).toBe(0);
  });
  it("time with no project is unallocated but still counts in the member total", () => {
    const r = allocateLabor({
      rates,
      hours: [
        { membershipId: "cara", projectId: "P1", month: march, hours: 30 },
        { membershipId: "cara", projectId: null, month: march, hours: 10 },
      ],
      tech: [],
      currency: "USD",
    });
    expect(r.get(`P1|${march}`)!.labor).toBe(3750);
    expect(r.get(`none|${march}`)!.labor).toBe(1250);
  });
  it("skips rates in another currency", () => {
    const r = allocateLabor({
      rates: [{ membershipId: "dan", monthlyRate: 9000, currency: "EUR", effectiveFrom: "2026-01-01", effectiveTo: null }],
      hours: [{ membershipId: "dan", projectId: "P1", month: march, hours: 10 }],
      tech: [],
      currency: "USD",
    });
    expect(r.get(`P1|${march}`)!.labor).toBe(0);
  });
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|sql)$/.test(name)) out.push(p);
  }
  return out;
}

describe("member rate isolation", () => {
  it("only the costs module, generated types and the costs migration mention member_rates", () => {
    const allowed = (p: string) =>
      p.includes(join("src", "lib", "costs")) || p.endsWith(join("supabase", "types.ts"));
    const offenders = [...walk("src"), ...walk("supabase/migrations")].filter((p) => {
      if (allowed(p)) return false;
      const text = readFileSync(p, "utf8");
      if (!text.includes("member_rates")) return false;
      // The migration that creates the table and the owner-only cost RPCs.
      return !(p.endsWith(".sql") && text.includes("project_cost_breakdown")) &&
        !(p.endsWith(".sql") && text.includes("member_rates_org_idx"));
    });
    expect(offenders).toEqual([]);
  });
});
