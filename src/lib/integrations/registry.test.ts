import { describe, expect, it } from "vitest";
import { PROVIDERS, getProvider } from "./registry";
import { mockProvider } from "./mock-provider";

describe("production integration catalogue", () => {
  it("exposes only working Asana", () => {
    expect(PROVIDERS.map((provider) => provider.key)).toEqual(["asana"]);
    expect(PROVIDERS.every((provider) => provider.available)).toBe(true);
    expect(getProvider("mock")).toBeUndefined();
  });
  it("keeps the mock provider accessible only through test imports", async () => {
    const entities = await mockProvider.fetchRemoteChanges({ connectionId: "test", organizationId: "org", workspaceId: "workspace" });
    expect(entities).toHaveLength(5);
  });
});