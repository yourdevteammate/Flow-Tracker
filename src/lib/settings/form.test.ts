import { describe, expect, it } from "vitest";
import { shouldPersistSetting } from "./form";
describe("settings blur persistence", () => {
  it("never writes from an unloaded or disabled field", () => {
    expect(shouldPersistSetting("0", 25, false, "workspace-1", "workspace-1")).toBe(false);
  });
  it("does not persist unchanged server values", () => {
    expect(shouldPersistSetting("25", 25, true, "workspace-1", "workspace-1")).toBe(false);
  });
  it("rejects a stale draft after switching workspaces", () => {
    expect(shouldPersistSetting("25", 10, true, "workspace-1", "workspace-2")).toBe(false);
  });
  it("persists a changed value only in its loaded workspace", () => {
    expect(shouldPersistSetting("30", 25, true, "workspace-1", "workspace-1")).toBe(true);
  });
});
