import { describe, expect, it, vi, afterEach } from "bun:test";
import {
  OUTBOUND_DELETE_FORBIDDEN,
  OutboundDeleteForbiddenError,
  assertOutboundCallAllowed,
  guardProvider,
  withPolicyFlags,
} from "./policy";
import { asanaFetch, setTaskCompleted } from "./asana/client.server";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function spyFetch() {
  const spy = vi.fn(async () => new Response(JSON.stringify({ data: {} }), { status: 200 }));
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
}

describe("outbound delete policy", () => {
  it("keeps the policy flag permanently on", () => {
    expect(OUTBOUND_DELETE_FORBIDDEN).toBe(true);
    expect(withPolicyFlags({ a: 1 })).toEqual({ a: 1, outbound_delete_forbidden: true });
  });

  it("blocks DELETE verbs and removal-style endpoints", () => {
    expect(() => assertOutboundCallAllowed("DELETE", "/tasks/1")).toThrow(
      OutboundDeleteForbiddenError,
    );
    expect(() => assertOutboundCallAllowed("POST", "/tasks/1/removeProject")).not.toThrow();
    expect(() => assertOutboundCallAllowed("POST", "/tasks/1/remove")).toThrow(
      OutboundDeleteForbiddenError,
    );
    expect(() => assertOutboundCallAllowed("GET", "/projects")).not.toThrow();
    expect(() => assertOutboundCallAllowed("PUT", "/tasks/1")).not.toThrow();
  });

  it("makes destructive provider methods unreachable", () => {
    const rogue = {
      key: "rogue",
      deleteRemote: async () => "boom",
      archiveRemote: async () => "boom",
      fetchRemoteChanges: async () => [],
    };
    const guarded = guardProvider(rogue);
    expect(() => guarded.deleteRemote()).toThrow(OutboundDeleteForbiddenError);
    expect(() => guarded.archiveRemote()).toThrow(OutboundDeleteForbiddenError);
  });

  it("refuses a DELETE through the Asana client, so local deletes cannot cascade", async () => {
    const spy = spyFetch();
    await expect(
      asanaFetch("token", "/tasks/123", { method: "DELETE" }),
    ).rejects.toBeInstanceOf(OutboundDeleteForbiddenError);
    // Bulk / cascade case: many synced items, still zero outbound calls.
    for (const gid of ["1", "2", "3"]) {
      await expect(
        asanaFetch("token", `/tasks/${gid}`, { method: "DELETE" }),
      ).rejects.toBeInstanceOf(OutboundDeleteForbiddenError);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("still allows completion push-back as a PUT update in both directions", async () => {
    const spy = spyFetch();
    await setTaskCompleted("token", "123", true);
    await setTaskCompleted("token", "123", false);
    expect(spy).toHaveBeenCalledTimes(2);
    for (const call of spy.mock.calls as unknown as [string, RequestInit][]) {
      expect(call[0]).toBe("https://app.asana.com/api/1.0/tasks/123");
      expect(call[1].method).toBe("PUT");
    }
  });
});

test("webhook subscriptions are the only DELETE ever allowed", () => {
  expect(() => assertOutboundCallAllowed("DELETE", "/webhooks/12345")).not.toThrow();
  expect(() => assertOutboundCallAllowed("DELETE", "/tasks/12345")).toThrow();
  expect(() => assertOutboundCallAllowed("DELETE", "/projects/12345")).toThrow();
  expect(() => assertOutboundCallAllowed("DELETE", "/webhooks/1/../tasks/2")).toThrow();
});
