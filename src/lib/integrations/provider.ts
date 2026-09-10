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
 * The contract every external PM tool implements.
 *
 * PLATFORM POLICY — outbound_delete_forbidden: true (permanent, not a toggle).
 * Sync is PULL-ONLY. A provider MUST NOT expose or implement any
 * delete/remove/archive/destroy method, and MUST NOT call a delete endpoint of
 * the external API under any code path (including cascades, bulk actions and
 * cleanup jobs). The single permitted outbound write is a narrow status /
 * completion UPDATE on an already-synced external task via pushLocalChanges,
 * and only when the connection enables it. Deleting or archiving an item
 * inside Timeflow Pro is a LOCAL operation only.
 *
 * Enforcement lives in ./policy.ts (guardProvider + assertOutboundCallAllowed).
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
  /**
   * Optional CREATE-ONLY capability: mirror a newly created local project into
   * the external tool once. Providers that implement it must never update or
   * remove anything afterwards — later edits are deliberately not pushed.
   */
  pushCreateProject?(ctx: SyncContext, projectId: string): Promise<{ externalId: string | null }>;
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
