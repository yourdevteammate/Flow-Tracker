import { describe, expect, it } from "vitest";
import { parseInboundUpdate, sha256Hex } from "./payload";

const base = { external_id: "jill-1", project: { name: "Acme Site" }, author_name: "Jill", body: "Kickoff done" };
const now = new Date("2026-12-02T12:00:00Z");

describe("inbound project update payload", () => {
  it("accepts a minimal update", () => {
    expect(parseInboundUpdate(base, now).ok).toBe(true);
  });
  it("accepts each project match key", () => {
    expect(parseInboundUpdate({ ...base, project: { id: "0d1122bc-773a-4cc3-b4cd-94ff5ed6d219" } }, now).ok).toBe(true);
    expect(parseInboundUpdate({ ...base, project: { mimas_id: "M-42" } }, now).ok).toBe(true);
  });
  it("rejects more than one match key", () => {
    expect(parseInboundUpdate({ ...base, project: { name: "A", mimas_id: "M" } }, now).ok).toBe(false);
  });
  it("rejects unknown tags", () => {
    expect(parseInboundUpdate({ ...base, tag: "late" }, now).ok).toBe(false);
    expect(parseInboundUpdate({ ...base, tag: "at_risk" }, now).ok).toBe(true);
  });
  it("rejects timestamps more than 5 minutes ahead", () => {
    expect(parseInboundUpdate({ ...base, occurred_at: "2026-12-02T12:04:00Z" }, now).ok).toBe(true);
    const r = parseInboundUpdate({ ...base, occurred_at: "2026-12-02T12:10:00Z" }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.details[0]?.field).toBe("occurred_at");
  });
  it("requires external_id, author and body", () => {
    const r = parseInboundUpdate({ project: { name: "A" } }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.details.map((d) => d.field).sort()).toEqual(["author_name", "body", "external_id"]);
  });
  it("hashes keys like the database (sha256 hex)", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
