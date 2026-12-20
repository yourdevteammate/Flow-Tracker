import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import {
  externalIdFromReply, MAX_DELIVERY_ATTEMPTS, parseInboundSync, retryDelaySeconds, signBody, webhookUrlError,
} from "./contract";

describe("inbound sync events", () => {
  it("accepts a task event that names the project and task by the other platform's ids", () => {
    const r = parseInboundSync({
      event: "task.updated", timestamp: "2026-12-20T17:25:00Z",
      project: { external_id: "INHOUSE-PRJ-101", name: "Mobile Redesign" },
      task: { external_id: "INHOUSE-TSK-502", title: "Setup OAuth Login", status: "In Progress", is_completed: false, priority: "high", assignee_email: "developer@company.com", due_date: "2026-12-31" },
    });
    expect(r.ok).toBe(true);
  });
  it("rejects a task event with no task", () => {
    expect(parseInboundSync({ event: "task.created", project: { external_id: "P" } }).ok).toBe(false);
  });
  it("rejects a project that is not identified", () => {
    expect(parseInboundSync({ event: "project.updated", project: { name: "X" } }).ok).toBe(false);
  });
  it("rejects malformed dates and unknown events", () => {
    expect(parseInboundSync({ event: "task.updated", project: { external_id: "P" }, task: { external_id: "T", due_date: "31/12/2026" } }).ok).toBe(false);
    expect(parseInboundSync({ event: "task.archived", project: { external_id: "P" } }).ok).toBe(false);
  });
});

describe("webhook address", () => {
  it("allows a public https address", () => {
    expect(webhookUrlError("https://your-app.com/api/webhooks/flowtracker")).toBeNull();
  });
  it.each(["http://your-app.com/hook", "https://localhost/hook", "https://10.0.0.5/hook", "https://[::1]/hook", "https://intranet/hook", "https://user:pw@your-app.com/hook", "not a url", ""])(
    "refuses %s", (value) => { expect(webhookUrlError(value)).not.toBeNull(); },
  );
});

describe("delivery retries", () => {
  it("backs off and gives up after the last attempt", () => {
    expect(retryDelaySeconds(1, 500)).toBe(30);
    expect(retryDelaySeconds(2, null)).toBe(60);
    expect(retryDelaySeconds(MAX_DELIVERY_ATTEMPTS, 500)).toBeNull();
  });
  it("does not retry a request the receiver refused, except rate limits", () => {
    expect(retryDelaySeconds(1, 401)).toBeNull();
    expect(retryDelaySeconds(1, 429)).toBe(30);
  });
});

describe("signature", () => {
  it("matches a standard HMAC-SHA256 of the raw body", async () => {
    const body = JSON.stringify({ event: "ping" });
    const expected = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
    expect(await signBody("secret", body)).toBe(expected);
  });
});

describe("webhook reply", () => {
  it("reads the other platform's id", () => {
    expect(externalIdFromReply('{"external_id":"TSK-9"}', "task")).toBe("TSK-9");
    expect(externalIdFromReply('{"task":{"external_id":42}}', "task")).toBe("42");
    expect(externalIdFromReply("ok", "task")).toBeNull();
  });
});
