/**
 * Supabase strips auth details out of the address as soon as it inspects them,
 * so we snapshot the original address the moment the app's code first loads.
 * Imported by the root route to guarantee it runs before any Supabase call.
 */
export const initialSearch = typeof window === "undefined" ? "" : window.location.search;
export const initialHash = typeof window === "undefined" ? "" : window.location.hash;
