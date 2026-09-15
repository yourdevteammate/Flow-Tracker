import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { setTaskAssignees, type TaskAssignee, type TaskRow } from "@/lib/tasks/api";
import {
  keepConfirmedAssignment,
  normalizeMembershipIds,
  replaceTaskAssignees,
  sameMembershipIds,
} from "@/lib/tasks/assignment-state";

export interface AssigneeOption {
  membershipId: string;
  name: string;
  email: string | null;
  /** Already on the project — assignable without adding them first. */
  isProjectMember: boolean;
}

/** A request that never answers must not leave a permanent spinner. */
function withTimeout<T>(promise: Promise<T>, ms = 20000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Saving took too long. Please check your connection and try again.")),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Radix locks page scroll/pointer events while an overlay is open. When the
 * surrounding list re-renders and unmounts the popover mid-close, that lock can
 * survive and the whole page stops responding. Always release it ourselves.
 */
function useReleasePointerLock(open: boolean) {
  useEffect(() => {
    if (open) return;
    const id = window.setTimeout(() => {
      if (document.body.style.pointerEvents === "none") document.body.style.pointerEvents = "";
    }, 350);
    return () => window.clearTimeout(id);
  }, [open]);
  useEffect(
    () => () => {
      if (document.body.style.pointerEvents === "none") document.body.style.pointerEvents = "";
    },
    [],
  );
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
  onToggle,
}: {
  options: AssigneeOption[];
  selected: string[];
  canAddMembers: boolean;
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
                disabled={blocked}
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
 *
 * Picking someone updates the control immediately and only writes to the
 * database once the picker is closed, so the surrounding list never refreshes
 * underneath an open popover.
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
}: {
  taskId: string;
  projectId: string;
  organizationId: string | null;
  workspaceId: string | null;
  assignees: { membershipId: string; name: string }[];
  canEdit: boolean;
  canManageMembers: boolean;
  variant?: "cell" | "field";
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { options } = useAssigneeOptions(projectId, organizationId, workspaceId);
  useReleasePointerLock(open);

  const saved = useMemo(
    () => normalizeMembershipIds(assignees.map((a) => a.membershipId)),
    [assignees],
  );
  /** Local selection while the picker is open / while saving. */
  const [draft, setDraft] = useState<string[] | null>(null);
  /** Last submitted selection, retained until refreshed server data confirms it. */
  const [committed, setCommitted] = useState<string[] | null>(null);
  const selected = draft ?? committed ?? saved;
  const draftRef = useRef<string[] | null>(null);
  draftRef.current = draft;

  useEffect(() => {
    if (committed && sameMembershipIds(committed, saved)) setCommitted(null);
  }, [committed, saved]);

  const nameFor = (id: string) =>
    options.find((o) => o.membershipId === id)?.name ??
    assignees.find((a) => a.membershipId === id)?.name ??
    "Member";

  const save = useMutation({
    mutationFn: async (rawIds: string[]) => {
      const ids = normalizeMembershipIds(rawIds);
      const toAdd = ids.filter(
        (id) => !options.find((o) => o.membershipId === id)?.isProjectMember,
      );
      if (toAdd.length) await withTimeout(addProjectMembers(projectId, toAdd));
      await withTimeout(setTaskAssignees(taskId, ids));
      return ids;
    },
    onMutate: async (ids) => {
      setCommitted(ids);
      setDraft(null);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["task", taskId] }),
        queryClient.cancelQueries({ queryKey: ["project-tasks", projectId] }),
        queryClient.cancelQueries({ queryKey: ["my-tasks"] }),
      ]);

      const taskSnapshot = queryClient.getQueryData<TaskRow | null>(["task", taskId]);
      const projectSnapshots = queryClient.getQueriesData<TaskRow[]>({
        queryKey: ["project-tasks", projectId],
      });
      const myTaskSnapshots = queryClient.getQueriesData<TaskRow[]>({ queryKey: ["my-tasks"] });
      const nextAssignees: TaskAssignee[] = ids.map((id) => ({
        membershipId: id,
        name: nameFor(id),
        avatarUrl: null,
      }));

      queryClient.setQueryData<TaskRow | null>(["task", taskId], (current) =>
        current ? replaceTaskAssignees(current, taskId, nextAssignees) : current,
      );
      queryClient.setQueriesData<TaskRow[]>({ queryKey: ["project-tasks", projectId] }, (current) =>
        current?.map((task) => replaceTaskAssignees(task, taskId, nextAssignees)),
      );
      queryClient.setQueriesData<TaskRow[]>({ queryKey: ["my-tasks"] }, (current) =>
        current?.map((task) => replaceTaskAssignees(task, taskId, nextAssignees)),
      );

      return { taskSnapshot, projectSnapshots, myTaskSnapshots };
    },
    onSuccess: async (ids) => {
      const confirmedAssignees: TaskAssignee[] = ids.map((id) => ({
        membershipId: id,
        name: nameFor(id),
        avatarUrl: null,
      }));
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["project-members", projectId] }),
        queryClient.refetchQueries({ queryKey: ["task", taskId] }),
        queryClient.refetchQueries({ queryKey: ["project-tasks", projectId] }),
        queryClient.refetchQueries({ queryKey: ["my-tasks"] }),
      ]);

      queryClient.setQueryData<TaskRow | null>(["task", taskId], (current) =>
        keepConfirmedAssignment(current, taskId, confirmedAssignees),
      );
      queryClient.setQueriesData<TaskRow[]>({ queryKey: ["project-tasks", projectId] }, (current) =>
        current?.map((task) =>
          keepConfirmedAssignment(task, taskId, confirmedAssignees) ?? task,
        ),
      );
      queryClient.setQueriesData<TaskRow[]>({ queryKey: ["my-tasks"] }, (current) =>
        current?.map((task) =>
          keepConfirmedAssignment(task, taskId, confirmedAssignees) ?? task,
        ),
      );
    },
    onError: (error: Error, _ids, context) => {
      if (context) {
        queryClient.setQueryData(["task", taskId], context.taskSnapshot);
        for (const [key, value] of context.projectSnapshots) queryClient.setQueryData(key, value);
        for (const [key, value] of context.myTaskSnapshots) queryClient.setQueryData(key, value);
      }
      setCommitted(null);
      setDraft(null);
      toast.error(error.message);
    },
  });

  const commit = (ids: string[]) => {
    const normalized = normalizeMembershipIds(ids);
    if (sameMembershipIds(normalized, committed ?? saved)) {
      setDraft(null);
      return;
    }
    save.mutate(normalized);
  };

  const toggle = (option: AssigneeOption) => {
    const current = draftRef.current ?? saved;
    const next = current.includes(option.membershipId)
      ? current.filter((id) => id !== option.membershipId)
      : [...current, option.membershipId];
    setDraft(next);
  };

  const onOpenChange = (next: boolean) => {
    if (save.isPending) return;
    setOpen(next);
    if (!next && draftRef.current) commit(draftRef.current);
  };

  const list = (
    <PickerList
      options={options}
      selected={selected}
      canAddMembers={canManageMembers}
      onToggle={toggle}
    />
  );

  if (variant === "field") {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {selected.map((id) => (
          <span
            key={id}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-1 text-[12px]"
          >
            <UserAvatar name={nameFor(id)} size={16} />
            {nameFor(id)}
            {canEdit ? (
              <button
                type="button"
                aria-label={`Remove ${nameFor(id)}`}
                className="text-muted-foreground hover:text-foreground"
                disabled={save.isPending}
                onClick={() => {
                  const next = selected.filter((other) => other !== id);
                  commit(next);
                }}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </span>
        ))}
        {canEdit ? (
          <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-[12px]"
                disabled={save.isPending}
              >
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
        ) : !selected.length ? (
          <span className="text-[12px] text-muted-foreground">Unassigned</span>
        ) : null}
      </div>
    );
  }

  const label = selected.length ? (
    <>
      <UserAvatar name={nameFor(selected[0]!)} size={22} />
      <span className="truncate">{nameFor(selected[0]!)}</span>
      {selected.length > 1 ? <span className="shrink-0">+{selected.length - 1}</span> : null}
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
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            selected.length
              ? `Change assignees (${selected.map(nameFor).join(", ")})`
              : "Assign this task"
          }
          className="flex min-w-0 items-center gap-1.5 rounded px-1 py-1 text-left text-[12px] text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          disabled={save.isPending}
        >
          {label}
          {save.isPending ? <Loader2 className="h-3 w-3 shrink-0 animate-spin" /> : null}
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
  useReleasePointerLock(open);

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
