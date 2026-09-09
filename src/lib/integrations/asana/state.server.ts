import { createHmac, timingSafeEqual } from "crypto";

/**
 * The OAuth `state` must survive a round trip through Asana without giving the
 * browser a way to point the callback at another tenant. So we sign it.
 */
export interface AsanaOAuthState {
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  returnTo: string;
  issuedAt: number;
}

const MAX_AGE_MS = 15 * 60 * 1000;

function secret(): string {
  const value = process.env["INTEGRATION_STATE_SECRET"];
  if (!value) throw new Error("INTEGRATION_STATE_SECRET is not configured");
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export function encodeState(state: AsanaOAuthState): string {
  const payload = Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeState(raw: string | null): AsanaOAuthState | null {
  if (!raw) return null;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;

  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AsanaOAuthState;
    if (!parsed.organizationId || !parsed.workspaceId) return null;
    if (Date.now() - parsed.issuedAt > MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}
