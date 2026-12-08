import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Link2,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog, EmptyState, StatusBadge, UserAvatar } from "@/components/app/common";
import type { ProjectMemberRow, SectionRow } from "@/lib/projects/api";
import { TaskAssigneeControl } from "@/components/app/task-assignee-picker";
import {
  TASK_ACTION_LABEL,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  addTaskComment,
  addTaskDependency,
  addTaskTag,
  createTask,
  createWorkspaceTag,
  deleteTask,
  deleteTaskAttachment,
  deleteTaskComment,
  fetchSubtasks,
  fetchTask,
  fetchTaskActivity,
  fetchTaskAttachments,
  fetchTaskComments,
  fetchTaskDependencies,
  fetchTaskTrackedSeconds,
  fetchTasks,
  fetchWorkspaceTags,
  mentionSegments,
  removeTaskDependency,
  removeTaskTag,
  setTaskStatus,
  signedAttachmentUrl,
  updateTask,
  updateTaskComment,
  uploadTaskAttachment,
  type TaskPriority,
  type TaskRow,
  type TaskStatus,
} from "@/lib/tasks/api";

const hoursFromMinutes = (m: number | null) => (m ? String(m / 60) : "");
const fmtDate = (v: string) => new Date(v).toLocaleString();
const fmtDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
};
const fmtSize = (bytes: number | null) =>
  bytes ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : "";

export interface TaskDetailProps {
  taskId: string | null;
  onOpenChange: (open: boolean) => void;
  canEdit: boolean;
  canDelete: boolean;
  /** Whether the viewer may add people to the project while assigning. */
  canManageMembers?: boolean;
  people?: ProjectMemberRow[];
  sections: SectionRow[];
  onChanged: () => void;
  /** Opens a different task inside the same drawer (subtasks, dependencies). */
  onOpenTask?: ((taskId: string) => void) | undefined;
}

export function TaskDetailDrawer(props: TaskDetailProps) {
  const { taskId, onOpenChange } = props;
  return (
    <Sheet open={Boolean(taskId)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-[560px]">
        {taskId ? <TaskDetailBody key={taskId} {...props} taskId={taskId} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function TaskDetailBody({
  taskId,
  canEdit,
  canDelete,
  canManageMembers,
  sections,
  onChanged,
  onOpenTask,
  onOpenChange,
}: TaskDetailProps & { taskId: string }) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const taskQuery = useQuery({ queryKey: ["task", taskId], queryFn: () => fetchTask(taskId) });
  const task = taskQuery.data ?? null;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["task", taskId] });
    onChanged();
  };

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description ?? "");
    }
  }, [task?.id, task?.updatedAt]);

  const save = useMutation({
    mutationFn: (patch: Partial<Parameters<typeof updateTask>[1]>) => {
      if (!task) throw new Error("Task not loaded");
      return updateTask(task.id, {
        title: patch.title ?? title,
        description: patch.description !== undefined ? patch.description : description,
        sectionId: patch.sectionId !== undefined ? patch.sectionId : task.sectionId,
        status: patch.status ?? task.status,
        priority: patch.priority ?? task.priority,
        startDate: patch.startDate !== undefined ? patch.startDate : task.startDate,
        dueDate: patch.dueDate !== undefined ? patch.dueDate : task.dueDate,
        estimatedMinutes:
          patch.estimatedMinutes !== undefined ? patch.estimatedMinutes : task.estimatedMinutes,
      });
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMutation = useMutation({
    mutationFn: (status: TaskStatus) => setTaskStatus(taskId, status),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });


  const remove = useMutation({
    mutationFn: () => deleteTask(taskId),
    onSuccess: () => {
      toast.success("Task deleted");
      onOpenChange(false);
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (taskQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
      </div>
    );
  }
  if (!task) {
    return (
      <div className="p-6">
        <EmptyState
          title="Task unavailable"
          description="It may have been deleted, or you no longer have access to it."
        />
      </div>
    );
  }

  const done = task.status === "completed";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-2 border-b border-border p-4">
        <Button
          size="sm"
          variant={done ? "default" : "outline"}
          className="h-8 shrink-0"
          disabled={!canEdit || statusMutation.isPending}
          onClick={() => statusMutation.mutate(done ? "todo" : "completed")}
        >
          {done ? (
            <>
              <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reopen
            </>
          ) : (
            <>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Complete
            </>
          )}
        </Button>
        <div className="min-w-0 flex-1">
          <Input
            value={title}
            disabled={!canEdit}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (title.trim() && title !== task.title) save.mutate({ title: title.trim() });
            }}
            className="h-8 border-transparent px-1 text-[14px] font-medium hover:border-border"
          />
          <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
            <span>{task.projectName}</span>
            {task.blocked ? <StatusBadge tone="warning">Blocked</StatusBadge> : null}
            {task.sourceType !== "internal" ? (
              <StatusBadge>{task.sourceType}</StatusBadge>
            ) : null}
            {task.externalUrl ? (
              <a
                href={task.externalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
              >
                <Link2 className="h-3 w-3" /> External
              </a>
            ) : null}
          </div>
        </div>
        {/* The sheet renders its own close control; a second one is duplicate UI. */}
      </div>

      <div className="flex-1 space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status">
            <Select
              value={task.status}
              disabled={!canEdit}
              onValueChange={(v) => statusMutation.mutate(v as TaskStatus)}
            >
              <SelectTrigger className="h-8 text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TASK_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {TASK_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Priority">
            <Select
              value={task.priority}
              disabled={!canEdit}
              onValueChange={(v) => save.mutate({ priority: v as TaskPriority })}
            >
              <SelectTrigger className="h-8 text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TASK_PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {TASK_PRIORITY_LABEL[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Section">
            <Select
              value={task.sectionId ?? "none"}
              disabled={!canEdit}
              onValueChange={(v) => save.mutate({ sectionId: v === "none" ? null : v })}
            >
              <SelectTrigger className="h-8 text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No section</SelectItem>
                {sections.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Estimate (hours)">
            <Input
              type="number"
              min={0}
              step="0.25"
              disabled={!canEdit}
              defaultValue={hoursFromMinutes(task.estimatedMinutes)}
              className="h-8 text-[12px]"
              onBlur={(e) =>
                save.mutate({
                  estimatedMinutes: e.target.value ? Math.round(Number(e.target.value) * 60) : null,
                })
              }
            />
          </Field>
          <Field label="Start date">
            <Input
              type="date"
              disabled={!canEdit}
              defaultValue={task.startDate ?? ""}
              className="h-8 text-[12px]"
              onChange={(e) => save.mutate({ startDate: e.target.value || null })}
            />
          </Field>
          <Field label="Due date">
            <Input
              type="date"
              disabled={!canEdit}
              defaultValue={task.dueDate ?? ""}
              className="h-8 text-[12px]"
              onChange={(e) => save.mutate({ dueDate: e.target.value || null })}
            />
          </Field>
        </div>

        <Field label="Assignees">
          <TaskAssigneeControl
            taskId={task.id}
            projectId={task.projectId}
            organizationId={task.organizationId}
            workspaceId={task.workspaceId}
            assignees={task.assignees}
            canEdit={canEdit}
            canManageMembers={canManageMembers ?? canDelete}
            variant="field"
          />
        </Field>

        <Field label="Description">
          <Textarea
            value={description}
            disabled={!canEdit}
            rows={4}
            className="text-[13px]"
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => {
              if (description !== (task.description ?? "")) save.mutate({ description });
            }}
          />
        </Field>

        <TagsSection task={task} canEdit={canEdit} onChanged={refresh} />
        <TrackedTime taskId={task.id} estimatedMinutes={task.estimatedMinutes} />

        <Tabs defaultValue="subtasks">
          <TabsList>
            <TabsTrigger value="subtasks">Subtasks</TabsTrigger>
            <TabsTrigger value="comments">Comments</TabsTrigger>
            <TabsTrigger value="files">Files</TabsTrigger>
            <TabsTrigger value="links">Dependencies</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="subtasks" className="mt-3">
            <Subtasks task={task} canEdit={canEdit} onChanged={refresh} onOpenTask={onOpenTask} />
          </TabsContent>
          <TabsContent value="comments" className="mt-3">
            <Comments taskId={task.id} canEdit={canEdit} />
          </TabsContent>
          <TabsContent value="files" className="mt-3">
            <Attachments task={task} canEdit={canEdit} />
          </TabsContent>
          <TabsContent value="links" className="mt-3">
            <Dependencies task={task} canEdit={canEdit} onOpenTask={onOpenTask} />
          </TabsContent>
          <TabsContent value="activity" className="mt-3">
            <Activity taskId={task.id} />
          </TabsContent>
        </Tabs>

        {canDelete ? (
          <div className="border-t border-border pt-3">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete task
            </Button>
            {task.sourceType && task.sourceType !== "internal" ? (
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                This won&apos;t affect the item in the connected app.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this task?"
        description={
          task.sourceType && task.sourceType !== "internal"
            ? "Subtasks are deleted too. Tracked time and history are kept. This won't affect the item in the connected app."
            : "Subtasks are deleted too. Tracked time and history are kept."
        }
        confirmLabel="Delete task"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          setConfirmDelete(false);
          remove.mutate();
        }}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <Label className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</Label>
      {children}
    </div>
  );
}


function TagsSection({
  task,
  canEdit,
  onChanged,
}: {
  task: TaskRow;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const tagsQuery = useQuery({
    queryKey: ["workspace-tags", task.workspaceId],
    queryFn: () => fetchWorkspaceTags(task.workspaceId),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["workspace-tags", task.workspaceId] });
    onChanged();
  };

  const attach = useMutation({
    mutationFn: async (value: string) => {
      const existing = (tagsQuery.data ?? []).find(
        (t) => t.name.toLowerCase() === value.trim().toLowerCase(),
      );
      const tagId = existing ? existing.id : await createWorkspaceTag(task.workspaceId, value.trim());
      await addTaskTag(task.id, tagId);
    },
    onSuccess: () => {
      setName("");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const detach = useMutation({
    mutationFn: (tagId: string) => removeTaskTag(task.id, tagId),
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Field label="Tags">
      <div className="flex flex-wrap items-center gap-1.5">
        {task.tags.map((t) => (
          <span
            key={t.id}
            className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px]"
          >
            {t.name}
            {canEdit ? (
              <button type="button" onClick={() => detach.mutate(t.id)} aria-label={`Remove ${t.name}`}>
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </span>
        ))}
        {canEdit ? (
          <div className="flex items-center gap-1">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) attach.mutate(name);
              }}
              placeholder="Add tag"
              className="h-7 w-[130px] text-[12px]"
            />
          </div>
        ) : null}
      </div>
    </Field>
  );
}

function TrackedTime({
  taskId,
  estimatedMinutes,
}: {
  taskId: string;
  estimatedMinutes: number | null;
}) {
  const { data } = useQuery({
    queryKey: ["task-tracked", taskId],
    queryFn: () => fetchTaskTrackedSeconds(taskId),
  });
  const seconds = data ?? 0;
  return (
    <div className="rounded border border-border bg-surface p-2.5 text-[12px]">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">Time you tracked on this task</span>
        <span className="font-medium">{fmtDuration(seconds)}</span>
      </div>
      {estimatedMinutes ? (
        <div className="mt-1 text-[11px] text-muted-foreground">
          Estimate {estimatedMinutes / 60}h
        </div>
      ) : null}
    </div>
  );
}

function Subtasks({
  task,
  canEdit,
  onChanged,
  onOpenTask,
}: {
  task: TaskRow;
  canEdit: boolean;
  onChanged: () => void;
  onOpenTask?: ((id: string) => void) | undefined;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const query = useQuery({
    queryKey: ["subtasks", task.id],
    queryFn: () => fetchSubtasks(task.id),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["subtasks", task.id] });
    onChanged();
  };

  const add = useMutation({
    mutationFn: () =>
      createTask(task.projectId, {
        title: title.trim(),
        parentTaskId: task.id,
        sectionId: task.sectionId,
      }),
    onSuccess: () => {
      setTitle("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => setTaskStatus(id, status),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const subtasks = query.data ?? [];
  return (
    <div className="space-y-2">
      {subtasks.map((s) => (
        <div key={s.id} className="flex items-center gap-2 rounded border border-border p-2">
          <input
            type="checkbox"
            checked={s.status === "completed"}
            disabled={!canEdit}
            onChange={(e) =>
              toggle.mutate({ id: s.id, status: e.target.checked ? "completed" : "todo" })
            }
          />
          <button
            type="button"
            className="flex-1 text-left text-[13px] hover:underline"
            onClick={() => onOpenTask?.(s.id)}
          >
            {s.title}
          </button>
          <span className="text-[11px] text-muted-foreground">{TASK_STATUS_LABEL[s.status]}</span>
        </div>
      ))}
      {!subtasks.length ? (
        <p className="text-[12px] text-muted-foreground">No subtasks yet.</p>
      ) : null}
      {canEdit ? (
        <div className="flex items-center gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && title.trim()) add.mutate();
            }}
            placeholder="Add a subtask"
            className="h-8 text-[12px]"
          />
          <Button size="sm" className="h-8" disabled={!title.trim()} onClick={() => add.mutate()}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Comments({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const query = useQuery({
    queryKey: ["task-comments", taskId],
    queryFn: () => fetchTaskComments(taskId),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["task-comments", taskId] });

  const post = useMutation({
    mutationFn: () => addTaskComment(taskId, draft.trim()),
    onSuccess: () => {
      setDraft("");
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const edit = useMutation({
    mutationFn: () => updateTaskComment(editing!.id, editing!.content.trim()),
    onSuccess: () => {
      setEditing(null);
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteTaskComment(id),
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });

  const comments = query.data ?? [];
  return (
    <div className="space-y-3">
      <ConfirmDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }} title="Delete comment?"
        description="The comment and its contents will be removed from this task."
        destructive confirmLabel="Delete comment" pending={remove.isPending}
        onConfirm={() => { if (deleteTarget && !remove.isPending) remove.mutate(deleteTarget); }} />
      {comments.map((c) => (
        <div key={c.id} className="rounded border border-border p-2.5">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <UserAvatar name={c.authorName} size={18} />
            <span className="font-medium text-foreground">{c.authorName}</span>
            <span>{fmtDate(c.createdAt)}</span>
            {c.edited ? <span>· edited</span> : null}
          </div>
          {editing?.id === c.id ? (
            <div className="mt-2 space-y-2">
              <Textarea
                rows={3}
                value={editing.content}
                onChange={(e) => setEditing({ id: c.id, content: e.target.value })}
                className="text-[13px]"
              />
              <div className="flex gap-2">
                <Button size="sm" className="h-7" onClick={() => edit.mutate()}>
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-[13px] whitespace-pre-wrap">
              {mentionSegments(c.content).map((seg, i) =>
                seg.mention ? (
                  <span key={i} className="font-medium text-primary">
                    {seg.text}
                  </span>
                ) : (
                  <span key={i}>{seg.text}</span>
                ),
              )}
            </p>
          )}
          <div className="mt-1.5 flex gap-2 text-[11px]">
            <button
              type="button"
              className="text-muted-foreground hover:underline"
              onClick={() => setEditing({ id: c.id, content: c.content })}
            >
              Edit
            </button>
            <button
              type="button"
              className="text-muted-foreground hover:underline"
              disabled={remove.isPending}
              onClick={() => setDeleteTarget(c.id)}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      {!comments.length ? (
        <p className="text-[12px] text-muted-foreground">No comments yet.</p>
      ) : null}
      {canEdit ? (
        <div className="space-y-2">
          <Textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a comment. Use @name to mention someone."
            className="text-[13px]"
          />
          <Button
            size="sm"
            className="h-8"
            disabled={!draft.trim() || post.isPending}
            onClick={() => post.mutate()}
          >
            Comment
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Attachments({ task, canEdit }: { task: TaskRow; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<Parameters<typeof deleteTaskAttachment>[0] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const query = useQuery({
    queryKey: ["task-attachments", task.id],
    queryFn: () => fetchTaskAttachments(task.id),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["task-attachments", task.id] });

  const upload = useMutation({
    mutationFn: (file: File) => uploadTaskAttachment(task, file),
    onSuccess: () => {
      toast.success("File added");
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (a: Parameters<typeof deleteTaskAttachment>[0]) => deleteTaskAttachment(a),
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });

  const open = async (path: string) => {
    try {
      window.open(await signedAttachmentUrl(path), "_blank", "noopener");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const files = query.data ?? [];
  return (
    <div className="space-y-2">
      <ConfirmDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }} title="Permanently delete attachment?"
        description={`“${deleteTarget?.fileName ?? "This file"}” is permanently removed from storage and detached from this task. This cannot be undone.`}
        destructive confirmLabel="Permanently delete file" pending={remove.isPending}
        onConfirm={() => { if (deleteTarget && !remove.isPending) remove.mutate(deleteTarget); }} />
      {files.map((f) => (
        <div key={f.id} className="flex items-center gap-2 rounded border border-border p-2">
          <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="flex-1 truncate text-[13px]">{f.fileName}</span>
          <span className="text-[11px] text-muted-foreground">{fmtSize(f.fileSize)}</span>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => void open(f.storagePath)}>
            <Download className="h-3.5 w-3.5" />
          </Button>
          {canEdit ? (
            <Button size="sm" variant="ghost" className="h-7" disabled={remove.isPending} aria-label={`Delete ${f.fileName}`} onClick={() => setDeleteTarget(f)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ))}
      {!files.length ? <p className="text-[12px] text-muted-foreground">No files yet.</p> : null}
      {canEdit ? (
        <>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={upload.isPending}
            onClick={() => fileRef.current?.click()}
          >
            {upload.isPending ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Paperclip className="mr-1 h-3.5 w-3.5" />
            )}
            Attach file
          </Button>
        </>
      ) : null}
    </div>
  );
}

function Dependencies({
  task,
  canEdit,
  onOpenTask,
}: {
  task: TaskRow;
  canEdit: boolean;
  onOpenTask?: ((id: string) => void) | undefined;
}) {
  const queryClient = useQueryClient();
  const [pick, setPick] = useState("");
  const query = useQuery({
    queryKey: ["task-dependencies", task.id],
    queryFn: () => fetchTaskDependencies(task.id),
  });
  const candidates = useQuery({
    queryKey: ["project-task-options", task.projectId],
    queryFn: () => fetchTasks({ projectId: task.projectId, sort: "title", limit: 200 }),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["task-dependencies", task.id] });

  const add = useMutation({
    mutationFn: () => addTaskDependency(task.id, pick),
    onSuccess: () => {
      setPick("");
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (dependsOn: string) => removeTaskDependency(task.id, dependsOn),
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });

  const links = query.data ?? [];
  const options = (candidates.data ?? []).filter(
    (t) => t.id !== task.id && !links.some((l) => l.taskId === t.id),
  );

  return (
    <div className="space-y-2">
      {links.map((l) => (
        <div key={`${l.direction}-${l.taskId}`} className="flex items-center gap-2 rounded border border-border p-2">
          <StatusBadge tone={l.direction === "blocked_by" ? "warning" : "neutral"}>
            {l.direction === "blocked_by" ? "Blocked by" : "Blocks"}
          </StatusBadge>
          <button
            type="button"
            className="flex-1 text-left text-[13px] hover:underline"
            onClick={() => onOpenTask?.(l.taskId)}
          >
            {l.title}
          </button>
          <span className="text-[11px] text-muted-foreground">{TASK_STATUS_LABEL[l.status]}</span>
          {canEdit && l.direction === "blocked_by" ? (
            <Button size="sm" variant="ghost" className="h-7" onClick={() => remove.mutate(l.taskId)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ))}
      {!links.length ? (
        <p className="text-[12px] text-muted-foreground">No dependencies.</p>
      ) : null}
      {canEdit ? (
        <div className="flex items-center gap-2">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger className="h-8 text-[12px]">
              <SelectValue placeholder="This task is blocked by…" />
            </SelectTrigger>
            <SelectContent>
              {options.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" className="h-8" disabled={!pick} onClick={() => add.mutate()}>
            Add
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Activity({ taskId }: { taskId: string }) {
  const query = useQuery({
    queryKey: ["task-activity", taskId],
    queryFn: () => fetchTaskActivity(taskId),
  });
  const rows = query.data ?? [];
  if (!rows.length) return <p className="text-[12px] text-muted-foreground">No activity yet.</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.id} className="text-[12px]">
          <span className="font-medium">{r.actorName ?? "Someone"}</span>{" "}
          <span className="text-muted-foreground">
            {TASK_ACTION_LABEL[r.action ?? ""] ?? r.action} · {fmtDate(r.createdAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}
