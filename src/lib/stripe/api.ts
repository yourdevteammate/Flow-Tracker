import { supabase } from "@/integrations/supabase/client";

/** Owner-only reads of the read-only Stripe mirror and start-date suggestions. */

export interface StripeState { lastSyncedAt: string | null; lastError: string | null; customerCount: number; chargeCount: number }
export interface StripeCustomer { id: string; stripeCustomerId: string; name: string | null; email: string | null; clientId: string | null }
export interface StartSuggestion {
  projectId: string; projectName: string; clientName: string; suggested: string | null;
  current: string | null; source: string | null; excluded: boolean; reason: string | null;
}

export async function fetchStripeState(organizationId: string): Promise<StripeState | null> {
  const { data, error } = await supabase.from("stripe_sync_state")
    .select("last_synced_at, last_error, customer_count, charge_count").eq("organization_id", organizationId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { lastSyncedAt: data.last_synced_at, lastError: data.last_error, customerCount: data.customer_count, chargeCount: data.charge_count } : null;
}

export async function fetchStripeCustomers(workspaceId: string): Promise<StripeCustomer[]> {
  const { data, error } = await supabase.from("stripe_customers")
    .select("id, stripe_customer_id, name, email, client_id").eq("workspace_id", workspaceId).order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ id: r.id, stripeCustomerId: r.stripe_customer_id, name: r.name, email: r.email, clientId: r.client_id }));
}

export async function mapCustomerToClient(customerId: string, clientId: string | null) {
  const { error } = await supabase.rpc("set_stripe_customer_client", { p_customer_id: customerId, p_client_id: clientId as string });
  if (error) throw new Error(error.message);
}

export async function fetchStartSuggestions(workspaceId: string): Promise<StartSuggestion[]> {
  const { data, error } = await supabase.rpc("project_start_suggestions", { p_workspace_id: workspaceId });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    projectId: r.project_id, projectName: r.project_name, clientName: r.client_name, suggested: r.suggested_start,
    current: r.current_start, source: r.start_date_source, excluded: r.excluded, reason: r.exception_reason,
  }));
}

export async function acceptStartSuggestion(projectId: string) {
  const { error } = await supabase.rpc("accept_start_suggestion", { p_project_id: projectId });
  if (error) throw new Error(error.message);
}

export async function setStartException(projectId: string, excluded: boolean, reason: string) {
  const { error } = await supabase.rpc("set_project_start_exception", { p_project_id: projectId, p_excluded: excluded, p_reason: reason });
  if (error) throw new Error(error.message);
}
