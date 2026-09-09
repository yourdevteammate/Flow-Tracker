import { comingSoonProvider, type SyncProvider } from "./provider";
import { mockProvider } from "./mock-provider";
import type { ProviderKey } from "./types";

/** Provider catalogue. Real tools land here as they are implemented. */
export const PROVIDERS: SyncProvider[] = [
  mockProvider,
  comingSoonProvider("asana", "Asana", "Sync Asana projects and tasks into your workspace."),
  comingSoonProvider("clickup", "ClickUp", "Bring ClickUp spaces, lists and tasks across."),
  comingSoonProvider("jira", "Jira", "Track time against Jira issues and epics."),
  comingSoonProvider("linear", "Linear", "Mirror Linear projects and issues."),
  comingSoonProvider("monday", "Monday", "Import Monday boards as projects."),
  comingSoonProvider("trello", "Trello", "Turn Trello boards and cards into trackable work."),
  comingSoonProvider("notion", "Notion", "Sync Notion databases used as task lists."),
];

export function getProvider(key: string): SyncProvider | undefined {
  return PROVIDERS.find((p) => p.key === key);
}

export function providerLabel(key: string): string {
  return getProvider(key)?.label ?? key;
}

export const PROVIDER_KEYS: ProviderKey[] = PROVIDERS.map((p) => p.key);
