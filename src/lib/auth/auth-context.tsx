import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Profile = Tables<"profiles">;

export interface AuthResult {
  ok: boolean;
  error?: string;
  /** Signup succeeded but the account still needs email confirmation. */
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isRecovery: boolean;
  profileError: string | null;
  reloadProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (input: { fullName: string; email: string; password: string }) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<AuthResult>;
  /** Pass currentPassword for a signed-in change; omit it during password recovery. */
  updatePassword: (password: string, currentPassword?: string) => Promise<AuthResult>;
  updateProfile: (patch: Partial<Profile>) => Promise<AuthResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Centralised redirect base so no preview URL is hardcoded anywhere. */
export function appOrigin() {
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Incorrect email or password.";
  if (m.includes("email not confirmed")) return "Please verify your email before signing in.";
  if (m.includes("user already registered") || m.includes("already been registered"))
    return "An account with this email already exists. Try signing in instead.";
  if (m.includes("email address") && m.includes("invalid"))
    return "That email address was rejected. Please use a real work email address.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled"))
    return "New sign-ups are currently disabled for this workspace.";
  if (m.includes("password should be")) return "Password is too short — use at least 8 characters.";
  if (m.includes("email rate limit") || m.includes("over_email_send_rate_limit"))
    return "We couldn't send the confirmation email right now (sending limit reached). Your details are fine — please try again in about an hour, or ask an admin to create your account.";
  if (m.includes("rate limit") || m.includes("too many"))
    return "Too many attempts. Please wait a moment and try again.";
  if (m.includes("network") || m.includes("fetch")) return "Network problem. Check your connection and try again.";
  return "Unable to complete that request. Please try again.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecovery, setIsRecovery] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const currentUserId = useRef<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    setProfileError(null);
    const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (error) {
      setProfileError("We couldn't load your profile.");
      return;
    }
    setProfile(data ?? null);
  }, []);

  useEffect(() => {
    let active = true;

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") setIsRecovery(true);
      if (event === "SIGNED_OUT") {
        currentUserId.current = null;
        setProfile(null);
        setSession(null);
        setIsLoading(false);
        return;
      }
      setSession(nextSession);
      const uid = nextSession?.user.id ?? null;
      if (uid && uid !== currentUserId.current) {
        currentUserId.current = uid;
        void loadProfile(uid);
      }
      setIsLoading(false);
    });

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        const uid = data.session?.user.id ?? null;
        if (uid && uid !== currentUserId.current) {
          currentUserId.current = uid;
          return loadProfile(uid);
        }
        return undefined;
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback<AuthContextValue["signIn"]>(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { ok: false, error: friendlyAuthError(error.message) };
    return { ok: true };
  }, []);

  const signUp = useCallback<AuthContextValue["signUp"]>(async ({ fullName, email, password }) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${appOrigin()}/login`,
        data: { full_name: fullName.trim() },
      },
    });
    if (error) return { ok: false, error: friendlyAuthError(error.message) };
    if (!data.session) return { ok: true, needsEmailConfirmation: true };
    return { ok: true };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    currentUserId.current = null;
    setProfile(null);
    setSession(null);
  }, []);

  const resetPassword = useCallback<AuthContextValue["resetPassword"]>(async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${appOrigin()}/reset-password`,
    });
    // Never reveal whether the account exists — only surface hard failures.
    if (error && !/user|not found/i.test(error.message)) {
      return { ok: false, error: friendlyAuthError(error.message) };
    }
    return { ok: true };
  }, []);

  const updatePassword = useCallback<AuthContextValue["updatePassword"]>(
    async (password, currentPassword) => {
      // A signed-in change re-checks the current password first; recovery links
      // already proved ownership of the mailbox, so they skip this step.
      if (currentPassword) {
        const { data } = await supabase.auth.getUser();
        const email = data.user?.email;
        if (!email) return { ok: false, error: "You need to be signed in to change your password." };
        const { error: verifyError } = await supabase.auth.signInWithPassword({
          email,
          password: currentPassword,
        });
        if (verifyError) return { ok: false, error: "Your current password is incorrect." };
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return { ok: false, error: friendlyAuthError(error.message) };
      setIsRecovery(false);
      return { ok: true };
    },
    [],
  );

  const updateProfile = useCallback<AuthContextValue["updateProfile"]>(
    async (patch) => {
      const uid = currentUserId.current;
      if (!uid) return { ok: false, error: "You are not signed in." };
      const { data, error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", uid)
        .select("*")
        .maybeSingle();
      if (error) return { ok: false, error: "Could not save your profile. Please try again." };
      if (data) setProfile(data);
      return { ok: true };
    },
    [],
  );

  const reloadProfile = useCallback(async () => {
    if (currentUserId.current) await loadProfile(currentUserId.current);
  }, [loadProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      profile,
      isLoading,
      isAuthenticated: !!session?.user,
      isRecovery,
      profileError,
      reloadProfile,
      signIn,
      signUp,
      signOut,
      resetPassword,
      updatePassword,
      updateProfile,
    }),
    [
      session,
      profile,
      isLoading,
      isRecovery,
      profileError,
      reloadProfile,
      signIn,
      signUp,
      signOut,
      resetPassword,
      updatePassword,
      updateProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/**
 * Same as useAuth, but returns null instead of throwing when no provider is
 * mounted. Public pages use this so a missing/late provider can never blank
 * the screen.
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
