import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ClientStatus = Database["public"]["Enums"]["client_status"];

export interface ClientRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  name: string;
  email: string | null;
  companyName: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  status: ClientStatus;
  createdAt: string;
  mimasId: string | null;
}

export interface ClientFilters {
  organizationId: string;
  workspaceId?: string | "all";
  status?: ClientStatus | "all";
  search?: string;
}

function mapClient(row: {
  id: string;
  organization_id: string;
  workspace_id: string;
  name: string;
  email: string | null;
  company_name: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  status: ClientStatus;
  created_at: string;
  mimas_id?: string | null;
}): ClientRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    name: row.name,
    email: row.email,
    companyName: row.company_name,
    phone: row.phone,
    address: row.address,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at,
    mimasId: row.mimas_id ?? null,
  };
}

const COLUMNS =
  "id, organization_id, workspace_id, name, email, company_name, phone, address, notes, status, created_at, mimas_id";

/** Client directory for the active organization — already filtered by RLS. */
export async function fetchClients(filters: ClientFilters): Promise<ClientRow[]> {
  let query = supabase
    .from("clients")
    .select(COLUMNS)
    .eq("organization_id", filters.organizationId)
    .is("deleted_at", null);

  if (filters.workspaceId && filters.workspaceId !== "all")
    query = query.eq("workspace_id", filters.workspaceId);
  if (filters.status && filters.status !== "all") query = query.eq("status", filters.status);

  const search = filters.search?.trim();
  if (search) {
    const safe = search.replace(/[%,()]/g, "");
    query = query.or(`name.ilike.%${safe}%,company_name.ilike.%${safe}%,email.ilike.%${safe}%`);
  }

  const { data, error } = await query.order("name").limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapClient);
}

export interface ClientInput {
  name: string;
  email?: string | null;
  companyName?: string | null;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
  status?: ClientStatus;
}

export async function createClient(
  organizationId: string,
  workspaceId: string,
  input: ClientInput,
): Promise<ClientRow> {
  const { data, error } = await supabase
    .from("clients")
    .insert({
      organization_id: organizationId,
      workspace_id: workspaceId,
      name: input.name.trim(),
      email: input.email?.trim() || null,
      company_name: input.companyName?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      status: input.status ?? "active",
    })
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapClient(data);
}

export async function updateClient(clientId: string, input: ClientInput): Promise<ClientRow> {
  const { data, error } = await supabase
    .from("clients")
    .update({
      name: input.name.trim(),
      email: input.email?.trim() || null,
      company_name: input.companyName?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      ...(input.status ? { status: input.status } : {}),
    })
    .eq("id", clientId)
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapClient(data);
}

/** Clients are never hard deleted — archiving keeps historical projects intact. */
export async function setClientStatus(clientId: string, status: ClientStatus): Promise<void> {
  const { error } = await supabase.from("clients").update({ status }).eq("id", clientId);
  if (error) throw new Error(error.message);
}
