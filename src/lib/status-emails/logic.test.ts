import { describe, expect, it } from "vitest";
import { automaticDraftDue, normalizeRecipients, normalizeWeekdays, periodStart } from "./logic";

const d = (s: string) => new Date(s);
const base = { weekdays: [1], latestActivityAt: null, latestCompletedAt: null, lastGeneratedAt: null };

describe("automaticDraftDue", () => {
  it("never drafts when off", () => {
    expect(automaticDraftDue({ ...base, cadence: "off", now: d("2026-12-07T10:00:00Z"), latestCompletedAt: d("2026-12-07T09:00:00Z") })).toBe(false);
  });
  it("feature cadence drafts only for work completed after the last draft", () => {
    const now = d("2026-12-08T10:00:00Z");
    expect(automaticDraftDue({ ...base, cadence: "feature", now, latestCompletedAt: d("2026-12-08T09:00:00Z"), lastGeneratedAt: d("2026-12-08T08:00:00Z") })).toBe(true);
    expect(automaticDraftDue({ ...base, cadence: "feature", now, latestCompletedAt: d("2026-12-08T07:00:00Z"), lastGeneratedAt: d("2026-12-08T08:00:00Z") })).toBe(false);
  });
  it("weekly drafts once on the chosen day and skips when nothing happened", () => {
    const monday = d("2026-12-07T10:00:00Z");
    expect(automaticDraftDue({ ...base, cadence: "weekly", now: monday, latestActivityAt: d("2026-12-05T10:00:00Z"), lastGeneratedAt: d("2026-11-30T10:00:00Z") })).toBe(true);
    expect(automaticDraftDue({ ...base, cadence: "weekly", now: monday, latestActivityAt: d("2026-12-07T09:00:00Z"), lastGeneratedAt: d("2026-12-07T08:00:00Z") })).toBe(false);
    expect(automaticDraftDue({ ...base, cadence: "weekly", now: monday, latestActivityAt: d("2026-11-29T10:00:00Z"), lastGeneratedAt: d("2026-11-30T10:00:00Z") })).toBe(false);
    expect(automaticDraftDue({ ...base, cadence: "weekly", now: d("2026-12-08T10:00:00Z"), latestActivityAt: d("2026-12-08T09:00:00Z") })).toBe(false);
  });
});

describe("periodStart", () => {
  it("starts at the last sent email, else 14 days back", () => {
    const now = d("2026-12-15T00:00:00Z");
    expect(periodStart(d("2026-12-10T00:00:00Z"), now).toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(periodStart(null, now).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("normalizeWeekdays / normalizeRecipients", () => {
  it("weekly needs one day, twice a week two", () => {
    expect(normalizeWeekdays("weekly", [1, 3]).error).not.toBeNull();
    expect(normalizeWeekdays("twice_weekly", [4, 1, 1]).days).toEqual([1, 4]);
    expect(normalizeWeekdays("twice_weekly", [1]).error).not.toBeNull();
  });
  it("requires valid recipients", () => {
    expect(normalizeRecipients([" A@x.com ", "a@x.com"]).emails).toEqual(["a@x.com"]);
    expect(normalizeRecipients([]).error).not.toBeNull();
    expect(normalizeRecipients(["nope"]).error).not.toBeNull();
  });
});
