import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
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
import { fetchTimeTargets, type TimeTargetOption } from "@/lib/time/api";

export interface TimeTarget {
  projectId: string | null;
  taskId: string | null;
  label: string;
}

/** Searchable project/task picker backed by the database (row-level security scoped). */
export function TimeTargetPicker({
  workspaceId,
  value,
  onSelect,
  placeholder = "Search task or project…",
  className,
  align = "start",
  children,
}: {
  workspaceId: string | null;
  value?: TimeTarget | null;
  onSelect: (target: TimeTarget) => void;
  placeholder?: string;
  className?: string;
  align?: "start" | "end";
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ["time-targets", workspaceId],
    queryFn: () => fetchTimeTargets(workspaceId!),
    enabled: Boolean(workspaceId) && open,
  });

  const options: TimeTargetOption[] = data ?? [];
  const tasks = options.filter((o) => o.taskId);
  const projects = options.filter((o) => !o.taskId);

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
          <CommandInput placeholder="Search tasks and projects…" />
          <CommandList className="max-h-[320px]">
            <CommandEmpty>No matching task or project.</CommandEmpty>
            {tasks.length ? (
              <CommandGroup heading="Tasks">
                {tasks.map((o) => (
                  <CommandItem
                    key={`task-${o.taskId}`}
                    value={`${o.taskTitle} ${o.projectName}`}
                    onSelect={() => {
                      onSelect({
                        projectId: o.projectId,
                        taskId: o.taskId,
                        label: o.taskTitle ?? o.projectName,
                      });
                      setOpen(false);
                    }}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: o.color ?? "var(--color-primary)" }}
                    />
                    <span className="flex-1 truncate">{o.taskTitle}</span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      {o.projectName}
                    </span>
                    {value?.taskId === o.taskId ? <Check className="h-3.5 w-3.5" /> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            <CommandGroup heading="Projects">
              {projects.map((o) => (
                <CommandItem
                  key={`project-${o.projectId}`}
                  value={o.projectName}
                  onSelect={() => {
                    onSelect({ projectId: o.projectId, taskId: null, label: o.projectName });
                    setOpen(false);
                  }}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: o.color ?? "var(--color-primary)" }}
                  />
                  <span className="flex-1 truncate">{o.projectName}</span>
                  <span className="text-[11px] text-muted-foreground">Project time</span>
                  {value?.projectId === o.projectId && !value?.taskId ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
