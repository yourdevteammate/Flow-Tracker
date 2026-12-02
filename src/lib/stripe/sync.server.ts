/**
 * Server-only Stripe read sync. Uses a restricted READ-ONLY key from the
 * STRIPE_READONLY_KEY secret; only GET requests are ever made. The key is never
 * returned, logged or stored in the database.
 */
const API = "https://api.stripe.com/v1";

async function listAll<T>(key: string, path: string, extra = ""): Promise<T[]> {
  const out: T[] = [];
  let after: string | null = null;
  for (let page = 0; page < 50; page++) {
    const qs = `limit=100${extra}${after ? `&starting_after=${encodeURIComponent(after)}` : ""}`;
    const res = await fetch(`${API}/${path}?${qs}`, { method: "GET", headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) {
      const status = res.status;
      throw new Error(status === 401 ? "Stripe rejected the key" : status === 403 ? "The Stripe key lacks read access to customers or charges" : `Stripe request failed (${status})`);
    }
    const body = (await res.json()) as { data: (T & { id: string })[]; has_more: boolean };
    out.push(...body.data);
    if (!body.has_more || !body.data.length) break;
    after = body.data[body.data.length - 1]!.id;
  }
  return out;
}

interface SCustomer { id: string; name: string | null; email: string | null }
interface SCharge { id: string; customer: string | null; amount: number; currency: string; created: number; status: string; paid: boolean; refunded: boolean }

export async function runStripeSync(organizationId: string, workspaceId: string) {
  const key = process.env["STRIPE_READONLY_KEY"];
  if (!key) throw new Error("Add the Stripe read-only key first");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  try {
    const customers = await listAll<SCustomer>(key, "customers");
    const charges = await listAll<SCharge>(key, "charges");
    const now = new Date().toISOString();
    for (let i = 0; i < customers.length; i += 500) {
      const { error } = await supabaseAdmin.from("stripe_customers").upsert(
        customers.slice(i, i + 500).map((c) => ({ organization_id: organizationId, workspace_id: workspaceId, stripe_customer_id: c.id, name: c.name, email: c.email, synced_at: now })),
        { onConflict: "organization_id,stripe_customer_id" },
      );
      if (error) throw new Error(error.message);
    }
    for (let i = 0; i < charges.length; i += 500) {
      const { error } = await supabaseAdmin.from("stripe_charges").upsert(
        charges.slice(i, i + 500).map((c) => ({
          organization_id: organizationId, stripe_charge_id: c.id, stripe_customer_id: c.customer, amount: c.amount / 100,
          currency: c.currency.toUpperCase(), paid_at: new Date(c.created * 1000).toISOString(), status: c.status,
          paid: c.paid, refunded: c.refunded, synced_at: now,
        })),
        { onConflict: "organization_id,stripe_charge_id" },
      );
      if (error) throw new Error(error.message);
    }
    await supabaseAdmin.from("stripe_sync_state").upsert({
      organization_id: organizationId, workspace_id: workspaceId, last_synced_at: now, last_error: null,
      customer_count: customers.length, charge_count: charges.length, updated_at: now,
    });
    return { customers: customers.length, charges: charges.length };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Stripe sync failed";
    await supabaseAdmin.from("stripe_sync_state").upsert({ organization_id: organizationId, workspace_id: workspaceId, last_error: message, updated_at: new Date().toISOString() });
    throw new Error(message);
  }
}
