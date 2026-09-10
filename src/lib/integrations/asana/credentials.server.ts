/**
 * Server-only access to the Vault-stored credential blob for a connection.
 *
 * The blob holds the OAuth tokens AND the per-connection webhook secrets. Every
 * write merges into the existing blob, so refreshing a token never drops the
 * webhook secrets (and vice versa).
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export interface StoredCredentials {
  accessToken?: string;
  refreshToken?: string | null;
  expiresAt?: number;
  /** Newest first. Several are kept so a rotation or re-handshake overlaps safely. */
  webhookSecrets?: string[];
  [key: string]: unknown;
}

export async function readCredentials(connectionId: string): Promise<StoredCredentials> {
  const { data, error } = await supabaseAdmin.rpc("service_read_integration_credentials", {
    p_connection_id: connectionId,
  } as never);
  if (error) throw new Error(error.message);
  return (data as unknown as StoredCredentials | null) ?? {};
}

export async function mergeCredentials(
  connectionId: string,
  patch: Partial<StoredCredentials>,
): Promise<StoredCredentials> {
  const current = await readCredentials(connectionId);
  const next = { ...current, ...patch };
  const { error } = await supabaseAdmin.rpc("service_write_integration_credentials", {
    p_connection_id: connectionId,
    p_credentials: next as never,
  } as never);
  if (error) throw new Error(error.message);
  return next;
}

const MAX_SECRETS = 5;

/** Stores a freshly handshaken webhook secret, keeping recent ones for rotation. */
export async function rememberWebhookSecret(connectionId: string, secret: string) {
  const current = await readCredentials(connectionId);
  const existing = (current.webhookSecrets ?? []).filter((s) => s !== secret);
  await mergeCredentials(connectionId, {
    webhookSecrets: [secret, ...existing].slice(0, MAX_SECRETS),
  });
}
