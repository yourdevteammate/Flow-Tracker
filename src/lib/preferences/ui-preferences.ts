import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

const key = (orgId: string | null | undefined, userId: string | null | undefined) =>
  ["ui-preferences", orgId ?? null, userId ?? null] as const;

/** Per-user, per-organization UI preference stored in user_ui_preferences. */
export function useUiPreference<T>(
  organizationId: string | null | undefined,
  userId: string | null | undefined,
  prefKey: string,
  fallback: T,
  validate?: (v: unknown) => v is T,
): [T, (next: T) => void] {
  const qc = useQueryClient();
  const qk = key(organizationId, userId);
  const { data } = useQuery({
    queryKey: qk,
    enabled: !!organizationId && !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_ui_preferences")
        .select("key, value")
        .eq("organization_id", organizationId!)
        .eq("user_id", userId!);
      if (error) throw new Error(error.message);
      return Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as Record<string, unknown>;
    },
  });
  const save = useMutation({
    mutationFn: async (value: T) => {
      const { error } = await supabase.from("user_ui_preferences").upsert(
        { organization_id: organizationId!, user_id: userId!, key: prefKey, value: (value ?? []) as NonNullable<Json> },
        { onConflict: "user_id,organization_id,key" },
      );
      if (error) throw new Error(error.message);
    },
  });
  const raw = data?.[prefKey];
  const value = raw === undefined || (validate && !validate(raw)) ? fallback : (raw as T);
  const set = (next: T) => {
    qc.setQueryData<Record<string, unknown>>(qk, (prev) => ({ ...(prev ?? {}), [prefKey]: next }));
    if (organizationId && userId) save.mutate(next);
  };
  return [value, set];
}

export const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");
