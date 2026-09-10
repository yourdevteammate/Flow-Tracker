import { describe, expect, it, vi, afterEach } from "bun:test";
import { createAsanaProject, createAsanaSection, listTeams } from "./asana/client.server";
import { OutboundDeleteForbiddenError, assertOutboundCallAllowed } from "./policy";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function spyFetch(payload: unknown = { data: { gid: "999", name: "New" } }) {
  const spy = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
}

describe("push-create to Asana", () => {
  it("creates a project with POST /projects and never a delete", async () => {
    const spy = spyFetch({ data: { gid: "123", name: "Website", permalink_url: "u" } });
    const project = await createAsanaProject("token", {
      workspaceGid: "w1",
      teamGid: "t1",
      name: "Website",
      notes: "hello",
    });
    expect(project.gid).toBe("123");
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://app.asana.com/api/1.0/projects");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      data: { name: "Website", workspace: "w1", team: "t1", notes: "hello" },
    });
  });

  it("creates sections with POST on the project's sections endpoint", async () => {
    const spy = spyFetch({ data: { gid: "s1", name: "Backlog" } });
    await createAsanaSection("token", "123", "Backlog");
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://app.asana.com/api/1.0/projects/123/sections");
    expect(init.method).toBe("POST");
  });

  it("reads teams with a plain GET", async () => {
    const spy = spyFetch({ data: [{ gid: "t1", name: "Delivery" }] });
    const teams = await listTeams("token", "w1");
    expect(teams).toEqual([{ gid: "t1", name: "Delivery" }]);
    const [, init] = spy.mock.calls[0] as unknown as [string, RequestInit | undefined];
    expect(init?.method ?? "GET").toBe("GET");
  });

  it("still refuses every content delete, so push-create adds no destructive path", () => {
    for (const path of ["/projects/123", "/sections/1", "/tasks/9"]) {
      expect(() => assertOutboundCallAllowed("DELETE", path)).toThrow(
        OutboundDeleteForbiddenError,
      );
    }
    expect(() => assertOutboundCallAllowed("POST", "/projects")).not.toThrow();
    expect(() => assertOutboundCallAllowed("POST", "/projects/123/sections")).not.toThrow();
  });
});
