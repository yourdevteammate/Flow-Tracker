import { supabase } from "@/integrations/supabase/client";
import type { PlatformRole } from "./types";

/**
 * Every call here goes through a security-definer function that checks
 * `private.is_platform_admin()` in the database. A customer calling these
 * receives an authorization error, not data — the /admin routes are only the
 * cosmetic layer.
 */

export type BillingType = "stripe" | "internal" | "comped";

export interface PlatformOrganization {
  id: string;
  name: string;
  status: string;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  member_count: number;
  workspace_count: number;
  plan_key: string | null;
  subscription_status: string | null;
  billing_type: BillingType | null;
  seat_quantity: number | null;
  current_period_start: string | null;
  current_period_end: string | null;
  last_payment_status: string | null;
  last_payment_at: string | null;
}

export interface PlatformCustomer {
  user_id: string;
  full_name: string | null;
  email: string | null;
  organization_id: string;
  organization_name: string;
  role: string;
  status: string;
  joined_at: string | null;
}

export interface PlatformAdminRow {
  id: string;
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: PlatformRole;
  status: string;
  created_at: string;
}

export async function fetchMyPlatformAdmin(): Promise<{ role: PlatformRole } | null> {
  const { data, error } = await supabase.rpc("my_platform_admin");
  if (error) return null;
  const row = (data ?? [])[0];
  return row ? { role: row.role as PlatformRole } : null;
}

export async function fetchPlatformOrganizations(): Promise<PlatformOrganization[]> {
  const { data, error } = await supabase.rpc("platform_list_organizations");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as PlatformOrganization[];
}

export async function fetchPlatformCustomers(): Promise<PlatformCustomer[]> {
  const { data, error } = await supabase.rpc("platform_list_customers");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as PlatformCustomer[];
}

export async function fetchPlatformAdmins(): Promise<PlatformAdminRow[]> {
  const { data, error } = await supabase.rpc("platform_list_admins");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as PlatformAdminRow[];
}

export async function setOrganizationStatus(
  organizationId: string,
  status: "active" | "suspended" | "cancelled",
): Promise<void> {
  const { error } = await supabase.rpc("platform_set_organization_status", {
    _organization_id: organizationId,
    _status: status,
  });
  if (error) throw new Error(error.message);
}
