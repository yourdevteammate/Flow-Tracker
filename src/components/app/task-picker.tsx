import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useOrganization } from "@/lib/auth/organization-context";
import { fetchProjects } from "@/lib/projects/api";
import { fetchTasks } from "@/lib/tasks/api";
import { fetchClients } from "@/lib/clients/api";

export interface TaskSelection {
  projectId: string | null;
  taskId: string | null;
  label: string;
}

/**
 * Searchable task/project picker used by the timer, manual time and planner.
 * Searches across tasks, projects and client names.
 */
export function TaskPicker({
  value,
  onSelect,
  placeholder = "Search task or project…",
  className,
  align = "start",
  children,
}: {
  value?: TaskSelection | null;
  onSelect: (selection: TaskSelection) => void;
  placeholder?: string;
  className?: string;
  align?: "start" | "end";
  children?: React.ReactNode;
}) {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const [open, setOpen] = useState(false);

  const organizationId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const membershipId = activeOrganizationMembership?.id ?? null;

  const projectsQuery = useQuery({
    queryKey: ["task-picker-projects", organizationId, workspaceId, membershipId],
    queryFn: () =>
      fetchProjects({
        organizationId: organizationId!,
        membershipId,
        workspaceId: workspaceId!,
        status: "open",
      }),
    enabled: open && !!organizationId && !!workspaceId,
  });

  const tasksQuery = useQuery({
    queryKey: ["task-picker-tasks", organizationId, workspaceId],
    queryFn: () =>
      fetchTasks({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
        status: "open",
        topLevelOnly: true,
        limit: 500,
      }),
    enabled: open && !!organizationId && !!workspaceId,
  });

  const clientsQuery = useQuery({
    queryKey: ["task-picker-clients", organizationId, workspaceId],
    queryFn: () =>
      fetchClients({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
      }),
    enabled: open && !!organizationId && !!workspaceId,
  });

  const isLoading = projectsQuery.isLoading || tasksQuery.isLoading || clientsQuery.isLoading;

  const options = useMemo(() => {
    const activeProjects = projectsQuery.data ?? [];
    const allTasks = tasksQuery.data ?? [];
    const clients = clientsQuery.data ?? [];
    const clientNameById = new Map(clients.map((c) => [c.id, c.name]));

    const tasks = allTasks
      .filter((t) => activeProjects.some((p) => p.id === t.projectId))
      .map((t) => {
        const project = activeProjects.find((p) => p.id === t.projectId)!;
        const clientName = project.clientId
          ? (clientNameById.get(project.clientId) ?? project.clientName)
          : null;
        return {
          key: `task-${t.id}`,
          search: `${t.title} ${project.name} ${clientName ?? ""}`,
          taskId: t.id,
          projectId: project.id,
          title: t.title,
          projectName: project.name,
          clientName: clientName ?? null,
          color: project.color,
        };
      });
    const projects = activeProjects.map((p) => {
      const clientName = p.clientId ? (clientNameById.get(p.clientId) ?? p.clientName) : null;
      return {
        key: `project-${p.id}`,
        search: `${p.name} ${clientName ?? ""}`,
        taskId: null,
        projectId: p.id,
        title: p.name,
        projectName: "Project-level time",
        clientName: clientName ?? null,
        color: p.color,
      };
    });
    return { tasks, projects };
  }, [projectsQuery.data, tasksQuery.data, clientsQuery.data]);

  const hasResults = options.tasks.length > 0 || options.projects.length > 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {children ?? (
          <button
            type="button"
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-md border border-input bg-surface px-2.5 text-left text-[13px] transition-colors hover:border-border-strong",
              className,
            )}
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className={cn("truncate", !value?.label && "text-muted-foreground")}>
              {value?.label || placeholder}
            </span>
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align={align} className="w-[420px] p-0">
        <Command
          filter={(val, search) => (val.toLowerCase().includes(search.toLowerCase()) ? 1 : 0)}
        >
          <CommandInput placeholder="Search tasks, projects, clients…" />
          <CommandList className="max-h-[320px]">
            {isLoading ? (
              <div className="p-4 text-center text-[13px] text-muted-foreground">Loading…</div>
            ) : !hasResults ? (
              <CommandEmpty>No matching task or project.</CommandEmpty>
            ) : (
              <>
                <CommandEmpty>No matching task or project.</CommandEmpty>
                <CommandGroup heading="Tasks">
                  {options.tasks.map((o) => (
                    <CommandItem
                      key={o.key}
                      value={o.search}
                      onSelect={() => {
                        onSelect({ projectId: o.projectId, taskId: o.taskId, label: o.title });
                        setOpen(false);
                      }}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: o.color ?? undefined }}
                      />
                      <span className="flex-1 truncate">{o.title}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {o.projectName}
                        {o.clientName ? ` · ${o.clientName}` : ""}
                      </span>
                      {value?.taskId === o.taskId ? <Check className="h-3.5 w-3.5" /> : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup heading="Projects">
                  {options.projects.map((o) => (
                    <CommandItem
                      key={o.key}
                      value={o.search}
                      onSelect={() => {
                        onSelect({ projectId: o.projectId, taskId: null, label: o.title });
                        setOpen(false);
                      }}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: o.color ?? undefined }}
                      />
                      <span className="flex-1 truncate">{o.title}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {o.clientName ?? "Internal"}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
