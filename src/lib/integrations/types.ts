import type { Database } from "@/integrations/supabase/types";

export type IntegrationStatus = Database["public"]["Enums"]["integration_status"];
export type SyncDirection = "pull" | "push";
export type SyncJobStatus = "queued" | "running" | "succeeded" | "failed" | "partial";
export type SyncEntityType = "project" | "task";

/** Providers the framework knows about. Extensible: adding one is a catalogue entry. */
export type ProviderKey =
  | "mock"
  | "asana"
  | "clickup"
  | "jira"
  | "linear"
  | "monday"
  | "trello"
  | "notion";

export interface ConnectionRow {
  id: string;
  organizationId: string;
  workspaceId: string | null;
  workspaceName: string | null;
  provider: string;
  status: IntegrationStatus;
  config: Record<string, unknown>;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  connectedBy: string | null;
}

export interface SyncJobRow {
  id: string;
  connectionId: string;
  direction: SyncDirection;
  status: SyncJobStatus;
  /** What put this job in the queue. */
  trigger: "manual" | "scheduled" | "webhook" | "push_create";
  /** For push_create jobs: the internal project id the push was for. */
  targetIds?: string[];
  createdAt: string;
  attempts: number;
  startedAt: string | null;
  completedAt: string | null;
  itemsProcessed: number;
  itemsFailed: number;
  errorMessage: string | null;
}

export interface SyncConflictRow {
  id: string;
  connectionId: string;
  entityType: SyncEntityType;
  internalEntityId: string | null;
  externalId: string;
  localSnapshot: Record<string, unknown>;
  remoteSnapshot: Record<string, unknown>;
  resolution: "pending" | "local" | "remote" | "ignored";
  createdAt: string;
}

export interface MappingRow {
  id: string;
  connectionId: string;
  entityType: SyncEntityType;
  internalEntityId: string;
  externalId: string;
  externalUrl: string | null;
  syncHash: string | null;
  lastSyncedAt: string | null;
}
