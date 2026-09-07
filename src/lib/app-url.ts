/**
 * Centralised application base URL. Works in the Lovable preview, in local
 * development and on a production custom domain — nothing is hardcoded.
 */
export function appBaseUrl(): string {
  const configured = import.meta.env["VITE_APP_URL"] as string | undefined;
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

/** Public invitation URL for a freshly issued raw token. */
export function invitationUrl(token: string): string {
  return `${appBaseUrl()}/invite/${token}`;
}
