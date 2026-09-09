import type { ProviderKey, SyncEntityType } from "./types";

/** One item as the external tool describes it. Provider-agnostic on purpose. */
export interface RemoteEntity {
  entityType: SyncEntityType;
  externalId: string;
  externalUrl: string | null;
  title: string;
  /** Optional external parent (a task's project, for example). */
  externalParentId?: string | null;
  /** Fingerprint used for change detection; providers compute it however they like. */
  syncHash: string;
  updatedAt: string;
  raw: Record<string, unknown>;
}

export interface LocalEntity {
  entityType: SyncEntityType;
  internalId: string;
  externalId: string | null;
  title: string;
  syncHash: string | null;
  updatedAt: string;
}

export interface ConflictDecision {
  /** Which side wins. Default policy is last-write-wins on updatedAt. */
  winner: "local" | "remote";
  reason: string;
}

export interface SyncContext {
  connectionId: string;
  organizationId: string;
  workspaceId: string;
}

/**
 * The contract every external PM tool implements. Stage 14 ships only the
 * mock provider; Asana/ClickUp/etc. plug in later without engine changes.
 */
export interface SyncProvider {
  key: ProviderKey;
  label: string;
  /** False until a real client exists — the UI shows "Coming soon". */
  available: boolean;
  description: string;
  fetchRemoteChanges(ctx: SyncContext, since: string | null): Promise<RemoteEntity[]>;
  pushLocalChanges(ctx: SyncContext, entities: LocalEntity[]): Promise<{ pushed: number }>;
  resolveConflict(local: LocalEntity, remote: RemoteEntity): ConflictDecision;
}

/** Shared default policy: last write wins, compared on updatedAt. */
export function lastWriteWins(local: LocalEntity, remote: RemoteEntity): ConflictDecision {
  const localTime = Date.parse(local.updatedAt);
  const remoteTime = Date.parse(remote.updatedAt);
  if (Number.isNaN(remoteTime)) return { winner: "local", reason: "Remote timestamp missing" };
  if (Number.isNaN(localTime)) return { winner: "remote", reason: "Local timestamp missing" };
  return remoteTime >= localTime
    ? { winner: "remote", reason: "Remote change is newer" }
    : { winner: "local", reason: "Local change is newer" };
}

/** Placeholder used by providers that are catalogued but not implemented yet. */
export function comingSoonProvider(
  key: ProviderKey,
  label: string,
  description: string,
): SyncProvider {
  const notReady = () => {
    throw new Error(`${label} is not available yet`);
  };
  return {
    key,
    label,
    available: false,
    description,
    fetchRemoteChanges: async () => notReady(),
    pushLocalChanges: async () => notReady(),
    resolveConflict: lastWriteWins,
  };
}
