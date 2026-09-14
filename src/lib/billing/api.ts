import { supabase } from "@/integrations/supabase/client";

export interface OrganizationSubscription {
  planKey: string | null;
  status: string | null;
  billingType: "stripe" | "internal" | "comped" | null;
  seatQuantity: number | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  lastPaymentStatus: string | null;
  lastPaymentAt: string | null;
  trialEndsAt: string | null;
}

/** Reads the organization's subscription. Returns null when none exists yet. */
export async function fetchSubscription(
  organizationId: string,
): Promise<OrganizationSubscription | null> {
  const { data, error } = await supabase
    .from("organization_subscriptions")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    planKey: data.plan_key,
    status: data.status,
    billingType: data.billing_type,
    seatQuantity: data.seat_quantity,
    currentPeriodStart: data.current_period_start,
    currentPeriodEnd: data.current_period_end,
    cancelAtPeriodEnd: data.cancel_at_period_end,
    lastPaymentStatus: data.last_payment_status,
    lastPaymentAt: data.last_payment_at,
    trialEndsAt: data.trial_ends_at,
  };
}

/** Active seats in use — the number a paid plan would be billed on. */
export async function fetchSeatCount(organizationId: string): Promise<number> {
  const { count, error } = await supabase
    .from("organization_memberships")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("status", "active");
  if (error) throw new Error(error.message);
  return count ?? 0;
}
