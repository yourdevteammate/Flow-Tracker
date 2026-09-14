/**
 * Keeps an invitation link alive across sign-up, email confirmation and sign-in
 * so an invited person is never dropped into company setup.
 */
const KEY = "chronoly.pending_invite_token";

export function rememberInviteToken(token: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(KEY, token);
  } catch {
    /* ignore */
  }
}

export function readInviteToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearInviteToken() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
