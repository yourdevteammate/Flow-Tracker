import { useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusBadge } from "@/components/app/common";
import { TaskTimerButton } from "./task-timer-button";
import { TaskAssigneeControl } from "./task-assignee-picker";
import { TaskDueDateControl, TaskPriorityControl, TaskStatusControl, TaskTagsControl } from "./task-row-controls";
import { updateTask, type TaskRow, type TaskStatus } from "@/lib/tasks/api";

const TASK_GRID =
  "grid grid-cols-[minmax(220px,1fr)_92px_150px_118px] md:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px] lg:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px_118px] xl:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px_118px_180px]";

function OverflowTooltip({ children }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const checkOverflow = () => {
    const node = ref.current;
    setOverflowing(Boolean(node && node.scrollWidth > node.clientWidth));
  };
  const text = (
    <span ref={ref} className="block truncate">
      {children}
    </span>
  );
  if (!overflowing) {
    return (
      <span onMouseEnter={checkOverflow} className="block min-w-0 truncate">
        {text}
      </span>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span onMouseEnter={checkOverflow} className="block min-w-0 truncate">
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-sm">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export function TaskRowLine({
  task,
  projectId = task.projectId,
  organizationId,
  workspaceId,
  trackedSeconds,
  canEdit,
  canManageMembers,
  draggable = false,
  allowTimerOnCompleted = true,
  stickyTitle = false,
  onDragStart,
  onOpen,
  onToggle,
  onChanged,
  onDelete,
}: {
  task: TaskRow;
  projectId?: string;
  organizationId: string | null;
  workspaceId: string | null;
  trackedSeconds: number;
  canEdit: boolean;
  canManageMembers: boolean;
  draggable?: boolean;
  allowTimerOnCompleted?: boolean;
  stickyTitle?: boolean;
  onDragStart?: () => void;
  onOpen: () => void;
  onToggle: (next: TaskStatus) => void | Promise<void>;
  onChanged: () => void;
  onDelete?: () => void;
}) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [savingTitle, setSavingTitle] = useState(false);
  useEffect(() => setTitle(task.title), [task.title]);

  const saveTitle = async () => {
    const next = title.trim();
    if (!next || next === task.title) {
      setTitle(task.title);
      setEditingTitle(false);
      return;
    }
    setSavingTitle(true);
    try {
      await updateTask(task.id, { title: next });
      onChanged();
      setEditingTitle(false);
      toast.success("Task renamed");
    } catch (error) {
      setTitle(task.title);
      toast.error(error instanceof Error ? error.message : "Task name could not be saved");
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      className={`${TASK_GRID} group h-11 items-center px-3 text-[14px] hover:bg-muted/25`}
    >
      <div className={`${stickyTitle ? "sticky left-0 " : ""}flex min-w-0 items-center gap-2`}>
        <Checkbox
          className="shrink-0 rounded-full"
          checked={task.status === "completed"}
          disabled={!canEdit}
          onCheckedChange={(checked) => {
            void Promise.resolve(onToggle(checked === true ? "completed" : "todo")).catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Could not update task"));
          }}
          aria-label={
            task.status === "completed" ? `Reopen ${task.title}` : `Complete ${task.title}`
          }
        />
        {editingTitle ? (
          <Input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => void saveTitle()}
            onKeyDown={(event) => {
              if (event.key === "Enter") void saveTitle();
              if (event.key === "Escape") {
                setTitle(task.title);
                setEditingTitle(false);
              }
            }}
            disabled={savingTitle}
            aria-label={`Rename ${task.title}`}
            className="h-8 min-w-0 flex-1 px-2 text-[14px]"
          />
        ) : (
          <button
            type="button"
            onClick={onOpen}
            className={`min-w-0 flex-1 text-left hover:underline ${
              task.status === "completed" ? "text-muted-foreground line-through" : ""
            }`}
          >
            <OverflowTooltip>{task.title}</OverflowTooltip>
          </button>
        )}
        {canEdit && !editingTitle ? (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => setEditingTitle(true)}
            aria-label={`Rename ${task.title}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        ) : null}
        {onDelete && !editingTitle ? (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 text-destructive opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        ) : null}
        {task.blocked ? (
          <StatusBadge tone="warning" className="shrink-0">
            Blocked
          </StatusBadge>
        ) : null}
      </div>
      <div className="min-w-0 pr-2">
        <TaskTimerButton
          taskId={task.id}
          projectId={projectId}
          title={task.title}
          totalSeconds={trackedSeconds}
          disabled={!allowTimerOnCompleted && (task.status === "completed" || task.status === "cancelled")}
        />
      </div>
      <div className="flex min-w-0 items-center gap-1.5 pr-3 text-[12px] text-muted-foreground">
        <TaskAssigneeControl
          taskId={task.id}
          projectId={projectId}
          organizationId={organizationId}
          workspaceId={workspaceId}
          assignees={task.assignees}
          canEdit={canEdit}
          canManageMembers={canManageMembers}
        />
      </div>
      <div className="min-w-0">
        <TaskDueDateControl task={task} canEdit={canEdit} onChanged={onChanged} />
      </div>
      <div className="hidden md:block">
        <TaskPriorityControl task={task} canEdit={canEdit} onChanged={onChanged} />
      </div>
      <div className="hidden lg:block">
        <TaskStatusControl task={task} canEdit={canEdit} onChanged={onChanged} />
      </div>
      <div className="hidden min-w-0 items-center gap-1 overflow-hidden xl:flex">
        <TaskTagsControl task={task} canEdit={canEdit} onChanged={onChanged} />
      </div>
    </div>
  );
}

