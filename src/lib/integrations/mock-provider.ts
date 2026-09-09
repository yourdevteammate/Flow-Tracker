import { lastWriteWins, type RemoteEntity, type SyncProvider } from "./provider";

/**
 * Deterministic fake provider. It proves the sync interface end to end
 * without any external API: same input always yields the same entities and
 * fingerprints, so change detection can be tested reliably.
 */
function hash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

const REMOTE_PROJECTS = [
  { id: "mock-proj-1", name: "Website relaunch" },
  { id: "mock-proj-2", name: "Mobile app v2" },
];

const REMOTE_TASKS = [
  { id: "mock-task-1", parent: "mock-proj-1", name: "Design homepage" },
  { id: "mock-task-2", parent: "mock-proj-1", name: "Build component library" },
  { id: "mock-task-3", parent: "mock-proj-2", name: "Set up release pipeline" },
];

export const mockProvider: SyncProvider = {
  key: "mock",
  label: "Demo provider",
  available: true,
  description: "A built-in sandbox provider used to exercise the sync pipeline safely.",

  async fetchRemoteChanges(ctx) {
    const stamp = new Date().toISOString();
    const projects: RemoteEntity[] = REMOTE_PROJECTS.map((p) => ({
      entityType: "project" as const,
      externalId: `${p.id}`,
      externalUrl: `https://demo.invalid/projects/${p.id}`,
      title: p.name,
      externalParentId: null,
      syncHash: hash(`${ctx.connectionId}:${p.id}:${p.name}`),
      updatedAt: stamp,
      raw: { id: p.id, name: p.name },
    }));

    const tasks: RemoteEntity[] = REMOTE_TASKS.map((t) => ({
      entityType: "task" as const,
      externalId: t.id,
      externalUrl: `https://demo.invalid/tasks/${t.id}`,
      title: t.name,
      externalParentId: t.parent,
      syncHash: hash(`${ctx.connectionId}:${t.id}:${t.name}`),
      updatedAt: stamp,
      raw: { id: t.id, name: t.name, project: t.parent },
    }));

    return [...projects, ...tasks];
  },

  async pushLocalChanges(_ctx, entities) {
    // Nothing leaves the app: the demo provider just acknowledges the batch.
    return { pushed: entities.length };
  },

  resolveConflict: lastWriteWins,
};
