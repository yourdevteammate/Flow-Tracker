import { describe, expect, it } from "vitest";
import { buildGmailQuery, normalizeClientEmails, pickTargets, senderAddress } from "./logic";

describe("client email rules", () => {
  it("allows at most 3 client emails per project", () => {
    expect(normalizeClientEmails(["a@x.com", "b@x.com", "c@x.com"]).error).toBeNull();
    expect(normalizeClientEmails(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]).error).toMatch(/at most 3/);
  });
  it("treats addresses case-insensitively and ignores duplicates", () => {
    expect(normalizeClientEmails([" A@X.com", "a@x.com", ""]).emails).toEqual(["a@x.com"]);
  });
  it("rejects invalid addresses", () => {
    expect(normalizeClientEmails(["not-an-email"]).error).toMatch(/not a valid/);
  });
  it("matches only the sender address", () => {
    expect(senderAddress("Jane Doe <Jane@Acme.com>")).toBe("jane@acme.com");
    expect(senderAddress("bob@acme.com")).toBe("bob@acme.com");
  });
  it("searches only the client senders", () => {
    expect(buildGmailQuery(["a@x.com", "b@x.com"], new Date(1_000_000))).toBe("from:(a@x.com OR b@x.com) after:1000");
    expect(buildGmailQuery(["a@x.com"], null)).toBe("from:(a@x.com) newer_than:14d");
  });
});

describe("shared client routing", () => {
  it("sends to the only linked project", () => {
    expect(pickTargets(["p1"], null)).toEqual({ projectIds: ["p1"], needsSorting: false });
  });
  it("sends to the project the AI picked", () => {
    expect(pickTargets(["p1", "p2"], 1)).toEqual({ projectIds: ["p2"], needsSorting: false });
  });
  it("sends unclear emails to every linked project for sorting", () => {
    expect(pickTargets(["p1", "p2"], null)).toEqual({ projectIds: ["p1", "p2"], needsSorting: true });
    expect(pickTargets(["p1", "p2"], 7)).toEqual({ projectIds: ["p1", "p2"], needsSorting: true });
  });
});
