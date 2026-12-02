import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Owner-only: true when the read-only Stripe key secret is configured (never reveals it). */
export const stripeKeyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ workspaceId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as never as { rpc: (n: string, a: object) => Promise<{ error: unknown }> })
      .rpc("assert_finance_owner", { p_workspace_id: data.workspaceId });
    if (error) throw new Error("Only owners can manage the Stripe connection");
    return { configured: Boolean(process.env["STRIPE_READONLY_KEY"]) };
  });

/** Owner-only read sync of Stripe customers and charges. */
export const syncStripe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ workspaceId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: org, error } = await (context.supabase as never as { rpc: (n: string, a: object) => Promise<{ data: string | null; error: unknown }> })
      .rpc("assert_finance_owner", { p_workspace_id: data.workspaceId });
    if (error || !org) throw new Error("Only owners can sync Stripe");
    const { runStripeSync } = await import("./sync.server");
    return runStripeSync(org, data.workspaceId);
  });
