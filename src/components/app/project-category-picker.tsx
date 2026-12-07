import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/app/common";
import { fetchClients } from "@/lib/clients/api";
import { setProjectCategory, type ProjectRow, type ProjectType } from "@/lib/projects/api";
import { PROJECT_CATEGORIES } from "@/lib/projects/grouping";

/** Inline category dropdown; choosing Client asks which client first. */
export function ProjectCategoryPicker({ project, disabled }: { project: ProjectRow; disabled?: boolean }) {
  const queryClient = useQueryClient();
  const [pickClient, setPickClient] = useState(false);
  const [confirmInternal, setConfirmInternal] = useState(false);
  const [clientId, setClientId] = useState<string>(project.clientId ?? "");

  const clientsQuery = useQuery({
    queryKey: ["clients", project.organizationId, project.workspaceId, "active-picker"],
    queryFn: () =>
      fetchClients({ organizationId: project.organizationId, workspaceId: project.workspaceId, status: "active" }),
    enabled: pickClient,
  });

  const save = useMutation({
    mutationFn: (v: { type: ProjectType; clientId: string | null }) =>
      setProjectCategory(project.id, v.type, v.clientId),
    onSuccess: () => {
      for (const key of ["projects", "nav-projects", "project", "client-projects"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      setPickClient(false);
      setConfirmInternal(false);
      toast.success("Category updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const choose = (v: string) => {
    const type = v as ProjectType;
    if (type === project.projectType) return;
    if (type === "client") {
      setClientId(project.clientId ?? "");
      setPickClient(true);
    } else if (type === "internal" && project.clientId) setConfirmInternal(true);
    else save.mutate({ type, clientId: project.clientId });
  };

  return (
    <>
      <Select value={project.projectType} onValueChange={choose} disabled={disabled || save.isPending}>
        <SelectTrigger className="h-7 w-[110px] text-[12px]" aria-label={`Category for ${project.name}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PROJECT_CATEGORIES.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Dialog open={pickClient} onOpenChange={setPickClient}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Which client is {project.name} for?</DialogTitle>
          </DialogHeader>
          <Select value={clientId} onValueChange={setClientId}>
            <SelectTrigger aria-label="Client">
              <SelectValue placeholder={clientsQuery.isLoading ? "Loading…" : "Choose a client"} />
            </SelectTrigger>
            <SelectContent>
              {(clientsQuery.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {clientsQuery.data && clientsQuery.data.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">Add a client on the Clients page first.</p>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPickClient(false)}>
              Cancel
            </Button>
            <Button
              disabled={!clientId || save.isPending}
              onClick={() => save.mutate({ type: "client", clientId })}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmInternal}
        onOpenChange={setConfirmInternal}
        title="Make this an internal project?"
        description="Internal projects have no client, so the client will be removed."
        confirmLabel="Make internal"
        onConfirm={() => save.mutate({ type: "internal", clientId: null })}
      />
    </>
  );
}
