import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "./client";

/**
 * Attaches the signed-in user's bearer token to every server function call so
 * `requireSupabaseAuth` can identify them.
 */
export const attachSupabaseAuth = createMiddleware({ type: "function" }).client(
  async ({ next }) => {
    if (typeof window === "undefined") return next();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? next({ headers: { Authorization: `Bearer ${token}` } }) : next();
  },
);
