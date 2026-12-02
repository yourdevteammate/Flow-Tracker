import { useQuery } from "@tanstack/react-query";
import { fetchProjectHealth, healthKey } from "./health";

export function useProjectHealth(workspaceId: string | null | undefined) {
  return useQuery({
    queryKey: healthKey(workspaceId),
    queryFn: () => fetchProjectHealth(workspaceId!),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });
}
