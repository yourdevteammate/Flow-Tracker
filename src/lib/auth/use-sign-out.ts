import { useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { clearOrganizationPreferences } from "./organization-context";

/** Signs out and tears down every trace of the previous user's context. */
export function useSignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    clearOrganizationPreferences();
    await supabase.auth.signOut();
    void navigate({ to: "/login", replace: true });
  }, [navigate, queryClient]);
}
