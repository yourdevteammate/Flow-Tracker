import { encryptConnectionKey, decryptConnectionKey } from "@/lib/connectionKeyCrypto.server";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function saveConnectionKeyForUser(
  userId: string,
  connectorId: string,
  connectionAPIKey: string,
  accountEmail: string | null,
) {
  const db = await admin();
  const { error } = await db.from("app_user_connections").upsert(
    {
      user_id: userId,
      connector_id: connectorId,
      connection_key_ciphertext: encryptConnectionKey(connectionAPIKey),
      account_email: accountEmail,
      reconnect_required: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,connector_id" },
  );
  if (error) throw error;
}

export interface StoredConnection {
  key: string;
  accountEmail: string | null;
  reconnectRequired: boolean;
}

export async function getConnectionForUser(userId: string, connectorId: string): Promise<StoredConnection | null> {
  const db = await admin();
  const { data, error } = await db
    .from("app_user_connections")
    .select("connection_key_ciphertext, account_email, reconnect_required")
    .eq("user_id", userId)
    .eq("connector_id", connectorId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    key: decryptConnectionKey(data.connection_key_ciphertext),
    accountEmail: data.account_email,
    reconnectRequired: data.reconnect_required,
  };
}

export async function markReconnectRequired(userId: string, connectorId: string) {
  const db = await admin();
  await db.from("app_user_connections").update({ reconnect_required: true, updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("connector_id", connectorId);
}

export async function deleteConnectionForUser(userId: string, connectorId: string) {
  const db = await admin();
  const { error } = await db.from("app_user_connections").delete().eq("user_id", userId).eq("connector_id", connectorId);
  if (error) throw error;
}

export async function listConnectedUsers(connectorId: string): Promise<string[]> {
  const db = await admin();
  const { data, error } = await db.from("app_user_connections").select("user_id")
    .eq("connector_id", connectorId).eq("reconnect_required", false);
  if (error) throw error;
  return (data ?? []).map((r) => r.user_id);
}
