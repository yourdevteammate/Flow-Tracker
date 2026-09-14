import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleUser, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { UserAvatar } from "@/components/app/common";
import { useIdentity } from "@/components/app/workspace";
import {
  addProjectMembers,
  fetchEligibleProjectMembers,
  fetchProjectMembers,
} from "@/lib/projects/api";
import { setTaskAssignees } from "@/lib/tasks/api";

export interface AssigneeOption {
  membershipId: string;
  name: string;
  email: string | null;
  /** Already on the project — assignable without adding them first. */
  isProjectMember: boolean;
}

/**
 * Everyone in the workspace who could work on this project, flagged with
 * whether they are already a project member. People who are not members yet
 * can still be picked when the viewer may manage project members — they are
 * added to the project first, then assigned.
 */
export function useAssigneeOptions(
  projectId: string | null,
  organizationId: string | null,
  workspaceId: string | null,
) {
  const membersQuery = useQuery({
    queryKey: ["project-members", projectId],
    queryFn: () => fetchProjectMembers(projectId!),
    enabled: Boolean(projectId),
  });
  const eligibleQuery = useQuery({
    queryKey: ["eligible-project-members", organizationId, workspaceId],
    queryFn: () => fetchEligibleProjectMembers(organizationId!, workspaceId!),
    enabled: Boolean(organizationId && workspaceId),
  });

  const options = useMemo<AssigneeOption[]>(() => {
    const members = membersQuery.data ?? [];
    const memberIds = new Set(members.map((m) => m.membershipId));
    const eligible = eligibleQuery.data ?? [];
    const all = new Map<string, AssigneeOption>();
    for (const m of members) {
      all.set(m.membershipId, {
        membershipId: m.membershipId,
        name: m.name,
        email: m.email,
        isProjectMember: true,
      });
    }
    for (const m of eligible) {
      if (all.has(m.membershipId)) continue;
      all.set(m.membershipId, {
        membershipId: m.membershipId,
        name: m.name,
        email: m.email,
        isProjectMember: memberIds.has(m.membershipId),
      });
    }
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [membersQuery.data, eligibleQuery.data]);

  return { options, isLoading: membersQuery.isLoading || eligibleQuery.isLoading };
}

function PickerList({
  options,
  selected,
  canAddMembers,
  pending,
  onToggle,
}: {
  options: AssigneeOption[];
  selected: string[];
  canAddMembers: boolean;
  pending: boolean;
  onToggle: (option: AssigneeOption) => void;
}) {
  const { membershipId } = useIdentity();
  const me = options.find((o) => o.membershipId === membershipId);
  const meSelected = Boolean(membershipId && selected.includes(membershipId));

  return (
    <Command>
      <CommandInput placeholder="Search people…" className="text-[13px]" />
      <CommandList>
        <CommandEmpty className="px-3 py-4 text-[12px] text-muted-foreground">
          Nobody matches that name.
        </CommandEmpty>
        {me && !meSelected ? (
          <CommandGroup>
            <CommandItem
              value={`assign to me ${me.name}`}
              onSelect={() => onToggle(me)}
              className="text-[13px]"
            >
              <UserAvatar name={me.name} size={18} />
              <span className="ml-2">Assign to me</span>
            </CommandItem>
          </CommandGroup>
        ) : null}
        <CommandGroup heading="People">
          {options.map((option) => {
            const on = selected.includes(option.membershipId);
            const blocked = !option.isProjectMember && !canAddMembers;
            return (
              <CommandItem
                key={option.membershipId}
                value={`${option.name} ${option.email ?? ""}`}
                disabled={blocked || pending}
                onSelect={() => {
                  if (blocked) return;
                  onToggle(option);
                }}
                className="text-[13px]"
              >
                <UserAvatar name={option.name} size={18} />
                <span className="ml-2 min-w-0 flex-1 truncate">
                  {option.name}
                  {blocked ? (
                    <span className="ml-1 text-[11px] text-muted-foreground">
                      (not on this project)
                    </span>
                  ) : !option.isProjectMember ? (
                    <span className="ml-1 text-[11px] text-muted-foreground">
                      (will be added to the project)
                    </span>
                  ) : null}
                </span>
                {on ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/**
 * Assignee control bound to a saved task. Used by the task list, the board
 * cards and the task detail panel so assigning works the same way everywhere.
 */
export function TaskAssigneeControl({
  taskId,
  projectId,
  organizationId,
  workspaceId,
  assignees,
  canEdit,
  canManageMembers,
  variant = "cell",
  onChanged,
}: {
  taskId: string;
  projectId: string;
  organizationId: string | null;
  workspaceId: string | null;
  assignees: { membershipId: string; name: string }[];
  canEdit: boolean;
  canManageMembers: boolean;
  variant?: "cell" | "field";
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { options } = useAssigneeOptions(projectId, organizationId, workspaceId);
  const selected = assignees.map((a) => a.membershipId);

  const save = useMutation({
    mutationFn: async ({ ids, add }: { ids: string[]; add: string | null }) => {
      if (add) await addProjectMembers(projectId, [add]);
      await setTaskAssignees(taskId, ids);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["project-members", projectId] });
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (option: AssigneeOption) => {
    const on = selected.includes(option.membershipId);
    const ids = on
      ? selected.filter((id) => id !== option.membershipId)
      : [...selected, option.membershipId];
    save.mutate({ ids, add: !on && !option.isProjectMember ? option.membershipId : null });
  };

  const list = (
    <PickerList
      options={options}
      selected={selected}
      canAddMembers={canManageMembers}
      pending={save.isPending}
      onToggle={toggle}
    />
  );

  if (variant === "field") {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {assignees.map((a) => (
          <span
            key={a.membershipId}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-1 text-[12px]"
          >
            <UserAvatar name={a.name} size={16} />
            {a.name}
            {canEdit ? (
              <button
                type="button"
                aria-label={`Remove ${a.name}`}
                className="text-muted-foreground hover:text-foreground"
                onClick={() =>
                  save.mutate({
                    ids: selected.filter((id) => id !== a.membershipId),
                    add: null,
                  })
                }
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </span>
        ))}
        {canEdit ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 gap-1 text-[12px]">
                {save.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Add people
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[260px] p-0">
              {list}
            </PopoverContent>
          </Popover>
        ) : !assignees.length ? (
          <span className="text-[12px] text-muted-foreground">Unassigned</span>
        ) : null}
      </div>
    );
  }

  const label = assignees.length ? (
    <>
      <UserAvatar name={assignees[0]!.name} size={22} />
      <span className="truncate">{assignees[0]!.name}</span>
      {assignees.length > 1 ? (
        <span className="shrink-0">+{assignees.length - 1}</span>
      ) : null}
    </>
  ) : (
    <CircleUser className="h-4 w-4 shrink-0 opacity-60" />
  );

  if (!canEdit) {
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
        {label}
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            assignees.length
              ? `Change assignees (${assignees.map((a) => a.name).join(", ")})`
              : "Assign this task"
          }
          className="flex min-w-0 items-center gap-1.5 rounded px-1 py-1 text-left text-[12px] text-muted-foreground hover:bg-muted/50 hover:text-foreground"
        >
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] p-0">
        {list}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Unsaved variant for the inline "Add task" row: it only collects a selection
 * and hands it back, so the task is created with its assignees in one call.
 */
export function NewTaskAssigneePicker({
  projectId,
  organizationId,
  workspaceId,
  selected,
  canManageMembers,
  onChange,
  trigger,
}: {
  projectId: string;
  organizationId: string | null;
  workspaceId: string | null;
  selected: string[];
  canManageMembers: boolean;
  onChange: (ids: string[]) => void;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { options } = useAssigneeOptions(projectId, organizationId, workspaceId);
  const chosen = options.filter((o) => selected.includes(o.membershipId));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            type="button"
            aria-label="Assign the new task"
            className="flex min-w-0 items-center gap-1.5 rounded px-1 py-1 text-[12px] text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            {chosen.length ? (
              <>
                <UserAvatar name={chosen[0]!.name} size={20} />
                <span className="truncate">{chosen[0]!.name}</span>
                {chosen.length > 1 ? <span>+{chosen.length - 1}</span> : null}
              </>
            ) : (
              <CircleUser className="h-4 w-4 opacity-60" />
            )}
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] p-0">
        <PickerList
          options={options}
          selected={selected}
          canAddMembers={canManageMembers}
          pending={false}
          onToggle={(option) =>
            onChange(
              selected.includes(option.membershipId)
                ? selected.filter((id) => id !== option.membershipId)
                : [...selected, option.membershipId],
            )
          }
        />
      </PopoverContent>
    </Popover>
  );
}
