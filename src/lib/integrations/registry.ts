import { comingSoonProvider, type SyncProvider } from "./provider";
import type { ProviderKey } from "./types";

/**
 * Asana runs entirely server-side (OAuth + API calls), so it keeps the catalogue
 * entry but never uses the browser sync engine.
 */
const asanaProvider: SyncProvider = {
  ...comingSoonProvider("asana", "Asana", "Sync Asana projects and tasks into your workspace."),
  available: true,
};

/** Provider catalogue. Real tools land here as they are implemented. */
export const PROVIDERS: SyncProvider[] = [
  asanaProvider,
];

export function getProvider(key: string): SyncProvider | undefined {
  return PROVIDERS.find((p) => p.key === key);
}

export function providerLabel(key: string): string {
  return getProvider(key)?.label ?? key;
}

export const PROVIDER_KEYS: ProviderKey[] = PROVIDERS.map((p) => p.key);
