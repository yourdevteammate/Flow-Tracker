import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/lib/auth/organization-context";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  fetchWorkspaceSettings,
  saveWorkspaceSettings,
  workspaceSettingsKey,
  type SharedWorkspaceSettings,
} from "./api";

/**
 * Workspace preferences shared by everyone in the workspace.
 * Falls back to sensible defaults while loading or when no row exists yet.
 */
export function useWorkspaceSettings() {
  const { activeOrganization, activeWorkspace, refresh } = useOrganization();
  const workspaceId = activeWorkspace?.id ?? null;
  const organizationId = activeOrganization?.id ?? null;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: workspaceSettingsKey(workspaceId),
    queryFn: () => fetchWorkspaceSettings(workspaceId!),
    enabled: !!workspaceId,
    staleTime: 60_000,
  });

  const settings = query.data ?? DEFAULT_WORKSPACE_SETTINGS;

  const mutation = useMutation({
    mutationFn: (next: SharedWorkspaceSettings) =>
      saveWorkspaceSettings(organizationId!, workspaceId!, next),
    onSuccess: (saved) => {
      queryClient.setQueryData(workspaceSettingsKey(workspaceId), saved);
    },
  });

  const update = useCallback(
    async (recipe: (draft: SharedWorkspaceSettings) => void) => {
      if (!workspaceId || !organizationId) throw new Error("No active workspace");
      const draft: SharedWorkspaceSettings = JSON.parse(JSON.stringify(settings));
      recipe(draft);
      await mutation.mutateAsync(draft);
    },
    [mutation, organizationId, settings, workspaceId],
  );

  const updateWorkspaceProfile = useCallback(
    async (patch: { name?: string; currency?: string }) => {
      if (!workspaceId) throw new Error("No active workspace");
      const { error } = await supabase.from("workspaces").update(patch).eq("id", workspaceId);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh, workspaceId],
  );

  return {
    settings,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    saving: mutation.isPending,
    update,
    updateWorkspaceProfile,
  };
}
