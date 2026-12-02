import { personName } from "@/lib/people/display-name";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type TaskPriority = Database["public"]["Enums"]["task_priority"];

export const TASK_STATUSES: TaskStatus[] = [
  "todo",
  "in_progress",
  "blocked",
  "completed",
  "cancelled",
];
export const TASK_PRIORITIES: TaskPriority[] = ["low", "normal", "high", "urgent"];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

/** The database defaults some RPC arguments; clearing a value needs an explicit null. */
const args = <T,>(v: Record<string, unknown>) => v as T;

function rpcError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

const escapeSearch = (term: string) => term.replace(/[%_,()]/g, " ").trim();

/* ------------------------------------------------------------------ *
 * Task rows
 * ------------------------------------------------------------------ */

export interface TaskAssignee {
  membershipId: string;
  name: string;
  avatarUrl: string | null;
}

export interface TaskRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  sectionId: string | null;
  parentTaskId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  startDate: string | null;
  dueDate: string | null;
  estimatedMinutes: number | null;
  completedAt: string | null;
  sourceType: Database["public"]["Enums"]["source_type"];
  externalUrl: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  assignees: TaskAssignee[];
  tags: { id: string; name: string; color: string | null }[];
  subtaskTotal: number;
  subtaskDone: number;
  commentCount: number;
  blocked: boolean;
}

const TASK_COLUMNS = `
  id, organization_id, workspace_id, project_id, section_id, parent_task_id, title, description,
  status, priority, start_date, due_date, estimated_minutes, completed_at, source_type,
  external_url, position, created_at, updated_at, projects!inner(name)
`;

type RawTask = Tables["tasks"]["Row"] & { projects: { name: string } | null };

export type TaskSort = "position" | "due" | "priority" | "created" | "updated" | "title";

export interface TaskFilters {
  projectId?: string;
  organizationId?: string;
  workspaceId?: string;
  status?: TaskStatus | "all" | "open";
  priority?: TaskPriority | "all";
  assigneeMembershipId?: string | "all" | "none";
  sectionId?: string | "all" | "none";
  tagId?: string | "all";
  due?: "all" | "today" | "upcoming" | "overdue" | "none";
  search?: string;
  sort?: TaskSort;
  /** Top-level tasks only; subtasks load with their parent. */
  topLevelOnly?: boolean;
  limit?: number;
}

const PRIORITY_ORDER: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Loads tasks with the light per-row extras a list needs (assignees, tags,
 * subtask progress, comment count, blocked flag). Comments, attachments and
 * activity stay lazy — they load only when a task is opened.
 */
export async function fetchTasks(filters: TaskFilters): Promise<TaskRow[]> {
  // A specific assignee is filtered in the database (inner join) so `limit`
  // applies after the filter; filtering afterwards hid people's tasks whenever
  // other tasks sorted first.
  const assigneeId =
    filters.assigneeMembershipId && filters.assigneeMembershipId !== "all" && filters.assigneeMembershipId !== "none"
      ? filters.assigneeMembershipId
      : null;
  let q = supabase
    .from("tasks")
    .select((assigneeId ? `${TASK_COLUMNS}, task_assignees!inner(organization_membership_id)` : TASK_COLUMNS) as typeof TASK_COLUMNS)
    .is("deleted_at", null)
    .limit(filters.limit ?? 500);
  if (assigneeId) q = q.eq("task_assignees.organization_membership_id", assigneeId);

  if (filters.projectId) q = q.eq("project_id", filters.projectId);
  if (filters.workspaceId) q = q.eq("workspace_id", filters.workspaceId);
  if (filters.organizationId) q = q.eq("organization_id", filters.organizationId);
  if (filters.topLevelOnly) q = q.is("parent_task_id", null);

  if (filters.status && filters.status !== "all") {
    if (filters.status === "open") q = q.not("status", "in", "(completed,cancelled)");
    else q = q.eq("status", filters.status);
  }
  if (filters.priority && filters.priority !== "all") q = q.eq("priority", filters.priority);
  if (filters.sectionId === "none") q = q.is("section_id", null);
  else if (filters.sectionId && filters.sectionId !== "all") q = q.eq("section_id", filters.sectionId);

  const today = todayISO();
  if (filters.due === "today") q = q.eq("due_date", today);
  else if (filters.due === "upcoming") q = q.gt("due_date", today);
  else if (filters.due === "overdue") q = q.lt("due_date", today).not("status", "in", "(completed,cancelled)");
  else if (filters.due === "none") q = q.is("due_date", null);

  const search = filters.search ? escapeSearch(filters.search) : "";
  if (search) q = q.ilike("title", `%${search}%`);

  switch (filters.sort ?? "position") {
    case "due":
      q = q.order("due_date", { ascending: true, nullsFirst: false });
      break;
    case "created":
      q = q.order("created_at", { ascending: false });
      break;
    case "updated":
      q = q.order("updated_at", { ascending: false });
      break;
    case "title":
      q = q.order("title");
      break;
    default:
      q = q.order("position");
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as unknown as RawTask[];

  if (filters.assigneeMembershipId === "none") {
    const ids = rows.map((r) => r.id);
    const { data: links } = ids.length
      ? await supabase
          .from("task_assignees")
          .select("task_id, organization_membership_id")
          .in("task_id", ids)
      : { data: [] as { task_id: string; organization_membership_id: string }[] };
    const assigned = new Set((links ?? []).map((l) => l.task_id));
    rows = rows.filter((r) => !assigned.has(r.id));
  }

  const enriched = await enrichTasks(rows);

  if (filters.tagId && filters.tagId !== "all") {
    return enriched.filter((t) => t.tags.some((g) => g.id === filters.tagId));
  }
  if ((filters.sort ?? "position") === "priority") {
    enriched.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  }
  return enriched;
}

async function enrichTasks(rows: RawTask[]): Promise<TaskRow[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);

  const [assigneeRes, tagRes, subtaskRes, commentRes, blockedRes] = await Promise.all([
    supabase
      .from("task_assignees")
      .select(
        "task_id, organization_membership_id, organization_memberships!task_assignees_organization_membership_id_fkey(profiles(full_name, display_name, email, avatar_url))",
      )
      .in("task_id", ids),
    supabase.from("task_tags").select("task_id, tags!inner(id, name, color)").in("task_id", ids),
    supabase
      .from("tasks")
      .select("parent_task_id, status")
      .in("parent_task_id", ids)
      .is("deleted_at", null),
    supabase.from("task_comments").select("task_id").in("task_id", ids).is("deleted_at", null),
    supabase.from("task_dependencies").select("task_id, depends_on_task_id").in("task_id", ids),
  ]);

  const relatedError =
    assigneeRes.error ?? tagRes.error ?? subtaskRes.error ?? commentRes.error ?? blockedRes.error;
  if (relatedError) throw new Error(relatedError.message);

  const assignees = new Map<string, TaskAssignee[]>();
  for (const a of (assigneeRes.data ?? []) as unknown as {
    task_id: string;
    organization_membership_id: string;
    organization_memberships: {
      profiles: { full_name: string; display_name: string | null; email?: string | null; avatar_url: string | null } | null;
    } | null;
  }[]) {
    const p = a.organization_memberships?.profiles;
    const list = assignees.get(a.task_id) ?? [];
    list.push({
      membershipId: a.organization_membership_id,
      name: personName(p, "Member"),
      avatarUrl: p?.avatar_url ?? null,
    });
    assignees.set(a.task_id, list);
  }

  const tags = new Map<string, { id: string; name: string; color: string | null }[]>();
  for (const t of (tagRes.data ?? []) as unknown as {
    task_id: string;
    tags: { id: string; name: string; color: string | null };
  }[]) {
    const list = tags.get(t.task_id) ?? [];
    if (t.tags) list.push(t.tags);
    tags.set(t.task_id, list);
  }

  const subTotal = new Map<string, number>();
  const subDone = new Map<string, number>();
  for (const s of subtaskRes.data ?? []) {
    if (!s.parent_task_id) continue;
    subTotal.set(s.parent_task_id, (subTotal.get(s.parent_task_id) ?? 0) + 1);
    if (s.status === "completed")
      subDone.set(s.parent_task_id, (subDone.get(s.parent_task_id) ?? 0) + 1);
  }

  const comments = new Map<string, number>();
  for (const c of commentRes.data ?? [])
    comments.set(c.task_id, (comments.get(c.task_id) ?? 0) + 1);

  const blocking = new Map<string, string[]>();
  for (const d of blockedRes.data ?? []) {
    const list = blocking.get(d.task_id) ?? [];
    list.push(d.depends_on_task_id);
    blocking.set(d.task_id, list);
  }
  const blockerIds = [...new Set([...blocking.values()].flat())];
  const openBlockers = new Set<string>();
  if (blockerIds.length) {
    const { data: blockers } = await supabase
      .from("tasks")
      .select("id, status")
      .in("id", blockerIds)
      .is("deleted_at", null);
    for (const b of blockers ?? [])
      if (b.status !== "completed" && b.status !== "cancelled") openBlockers.add(b.id);
  }

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    projectName: row.projects?.name ?? "",
    sectionId: row.section_id,
    parentTaskId: row.parent_task_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    startDate: row.start_date,
    dueDate: row.due_date,
    estimatedMinutes: row.estimated_minutes,
    completedAt: row.completed_at,
    sourceType: row.source_type,
    externalUrl: row.external_url,
    position: Number(row.position),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    assignees: assignees.get(row.id) ?? [],
    tags: tags.get(row.id) ?? [],
    subtaskTotal: subTotal.get(row.id) ?? 0,
    subtaskDone: subDone.get(row.id) ?? 0,
    commentCount: comments.get(row.id) ?? 0,
    blocked: (blocking.get(row.id) ?? []).some((b) => openBlockers.has(b)),
  }));
}

export async function fetchTask(taskId: string): Promise<TaskRow | null> {
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq("id", taskId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const [row] = await enrichTasks([data as unknown as RawTask]);
  return row ?? null;
}

export async function fetchSubtasks(parentTaskId: string): Promise<TaskRow[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq("parent_task_id", parentTaskId)
    .is("deleted_at", null)
    .order("position");
  if (error) throw new Error(error.message);
  return enrichTasks((data ?? []) as unknown as RawTask[]);
}

/* ------------------------------------------------------------------ *
 * Mutations (all go through server-side RPCs)
 * ------------------------------------------------------------------ */

export interface TaskInput {
  title: string;
  description?: string | null;
  sectionId?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  estimatedMinutes?: number | null;
  assigneeIds?: string[];
  tagIds?: string[];
  parentTaskId?: string | null;
}

type CreateArgs = Database["public"]["Functions"]["create_task"]["Args"];
/** Undefined preserves a value; explicit null clears it. */
export function mergeTaskInput(current: TaskInput, patch: Partial<TaskInput>): TaskInput {
  const defined = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  return { ...current, ...defined };
}

export async function createTask(projectId: string, input: TaskInput): Promise<string> {
  const { data, error } = await supabase.rpc(
    "create_task",
    args<CreateArgs>({
      p_project_id: projectId,
      p_title: input.title,
      p_description: input.description ?? null,
      p_section_id: input.sectionId ?? null,
      p_status: input.status ?? "todo",
      p_priority: input.priority ?? "normal",
      p_start_date: input.startDate ?? null,
      p_due_date: input.dueDate ?? null,
      p_estimated_minutes: input.estimatedMinutes ?? null,
      p_assignee_ids: input.assigneeIds ?? [],
      p_tag_ids: input.tagIds ?? [],
      p_parent_task_id: input.parentTaskId ?? null,
    }),
  );
  rpcError(error);
  const taskId = (data as { task_id: string }).task_id;
  if (input.assigneeIds?.length) notifyAssignees(taskId);
  return taskId;
}

function notifyAssignees(taskId: string) {
  void import("@/lib/notifications/task-emails.functions")
    .then(({ notifyTaskAssignees }) => notifyTaskAssignees({ data: { taskId } }))
    .catch((err) => console.warn("Assignment email not sent", err));
}

export async function updateTask(taskId: string, input: Partial<TaskInput>): Promise<void> {
  const { data: current, error: readError } = await supabase.from("tasks")
    .select("title, description, section_id, status, priority, start_date, due_date, estimated_minutes")
    .eq("id", taskId).is("deleted_at", null).single();
  rpcError(readError);
  if (!current) throw new Error("Task not found");
  const next = mergeTaskInput({
    title: current.title, description: current.description, sectionId: current.section_id,
    status: current.status, priority: current.priority, startDate: current.start_date,
    dueDate: current.due_date, estimatedMinutes: current.estimated_minutes,
  }, input);
  const { error } = await supabase.rpc(
    "update_task_patch",
    {
      p_task_id: taskId,
      p_patch: {
        title: next.title, description: next.description ?? null, sectionId: next.sectionId ?? null,
        status: next.status ?? null, priority: next.priority ?? null, startDate: next.startDate ?? null,
        dueDate: next.dueDate ?? null, estimatedMinutes: next.estimatedMinutes ?? null,
      },
    },
  );
  rpcError(error);
  if (input.assigneeIds) await setTaskAssignees(taskId, input.assigneeIds);
}

export async function setTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  const { error } = await supabase.rpc("set_task_status", {
    p_task_id: taskId,
    p_status: status,
  });
  rpcError(error);
}

export async function moveTask(
  taskId: string,
  sectionId: string | null,
  position?: number,
): Promise<void> {
  const { error } = await supabase.rpc(
    "move_task",
    args<Database["public"]["Functions"]["move_task"]["Args"]>({
      p_task_id: taskId,
      p_section_id: sectionId,
      p_position: position ?? null,
    }),
  );
  rpcError(error);
}

export async function reorderTasks(
  projectId: string,
  sectionId: string | null,
  taskIds: string[],
): Promise<void> {
  const { error } = await supabase.rpc("reorder_tasks", {
    p_project_id: projectId,
    p_section_id: sectionId as string,
    p_task_ids: taskIds,
  });
  rpcError(error);
}

export async function deleteTask(taskId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_task", { p_task_id: taskId });
  rpcError(error);
}

export async function setTaskAssignees(taskId: string, membershipIds: string[]): Promise<TaskRow> {
  const normalizedIds = [...new Set(membershipIds.filter(Boolean))];
  const { data, error } = await supabase.rpc("set_task_assignees", {
    p_task_id: taskId,
    p_membership_ids: normalizedIds,
  });
  rpcError(error);
  const savedIds = ((data as { assignee_ids?: string[] } | null)?.assignee_ids ?? []).sort();
  if (
    savedIds.length !== normalizedIds.length ||
    savedIds.some((id, index) => id !== [...normalizedIds].sort()[index])
  ) {
    throw new Error("The saved assignees did not match your selection. Please try again.");
  }
  if (normalizedIds.length) notifyAssignees(taskId);
  const task = await fetchTask(taskId);
  if (!task) throw new Error("The task could not be reloaded after assigning people.");
  return task;
}

/* ---------------- tags ---------------- */

export interface TagRow {
  id: string;
  name: string;
  color: string | null;
}

export async function fetchWorkspaceTags(workspaceId: string): Promise<TagRow[]> {
  const { data, error } = await supabase
    .from("tags")
    .select("id, name, color")
    .eq("workspace_id", workspaceId)
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createWorkspaceTag(
  workspaceId: string,
  name: string,
  color?: string | null,
): Promise<string> {
  const { data, error } = await supabase.rpc(
    "create_workspace_tag",
    args<Database["public"]["Functions"]["create_workspace_tag"]["Args"]>({
      p_workspace_id: workspaceId,
      p_name: name,
      p_color: color ?? null,
    }),
  );
  rpcError(error);
  return (data as { tag_id: string }).tag_id;
}

export async function addTaskTag(taskId: string, tagId: string): Promise<void> {
  const { error } = await supabase.rpc("add_task_tag", { p_task_id: taskId, p_tag_id: tagId });
  rpcError(error);
}

export async function removeTaskTag(taskId: string, tagId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_task_tag", { p_task_id: taskId, p_tag_id: tagId });
  rpcError(error);
}

/* ---------------- dependencies ---------------- */

export interface DependencyRow {
  taskId: string;
  title: string;
  status: TaskStatus;
  direction: "blocked_by" | "blocking";
}

export async function fetchTaskDependencies(taskId: string): Promise<DependencyRow[]> {
  const [outgoing, incoming] = await Promise.all([
    supabase.from("task_dependencies").select("depends_on_task_id").eq("task_id", taskId),
    supabase.from("task_dependencies").select("task_id").eq("depends_on_task_id", taskId),
  ]);
  const ids = [
    ...(outgoing.data ?? []).map((r) => ({ id: r.depends_on_task_id, dir: "blocked_by" as const })),
    ...(incoming.data ?? []).map((r) => ({ id: r.task_id, dir: "blocking" as const })),
  ];
  if (!ids.length) return [];
  const { data } = await supabase
    .from("tasks")
    .select("id, title, status")
    .in(
      "id",
      ids.map((i) => i.id),
    )
    .is("deleted_at", null);
  const byId = new Map((data ?? []).map((t) => [t.id, t]));
  return ids
    .filter((i) => byId.has(i.id))
    .map((i) => ({
      taskId: i.id,
      title: byId.get(i.id)!.title,
      status: byId.get(i.id)!.status,
      direction: i.dir,
    }));
}

export async function addTaskDependency(taskId: string, dependsOnTaskId: string): Promise<void> {
  const { error } = await supabase.rpc("add_task_dependency", {
    p_task_id: taskId,
    p_depends_on_task_id: dependsOnTaskId,
  });
  rpcError(error);
}

export async function removeTaskDependency(taskId: string, dependsOnTaskId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_task_dependency", {
    p_task_id: taskId,
    p_depends_on_task_id: dependsOnTaskId,
  });
  rpcError(error);
}

/* ---------------- comments ---------------- */

export interface CommentRow {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  authorMembershipId: string | null;
  authorName: string;
  authorAvatar: string | null;
}

export async function fetchTaskComments(taskId: string): Promise<CommentRow[]> {
  const { data, error } = await supabase
    .from("task_comments")
    .select(
      "id, content, created_at, updated_at, author_membership_id, organization_memberships!task_comments_author_membership_id_fkey(profiles(full_name, display_name, email, avatar_url))",
    )
    .eq("task_id", taskId)
    .is("deleted_at", null)
    .order("created_at");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as {
    id: string;
    content: string;
    created_at: string;
    updated_at: string;
    author_membership_id: string | null;
    organization_memberships: {
      profiles: { full_name: string; display_name: string | null; email?: string | null; avatar_url: string | null };
    } | null;
  }[]).map((c) => {
    const p = c.organization_memberships?.profiles;
    return {
      id: c.id,
      content: c.content,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      edited: new Date(c.updated_at).getTime() - new Date(c.created_at).getTime() > 2000,
      authorMembershipId: c.author_membership_id,
      authorName: personName(p, "Member"),
      authorAvatar: p?.avatar_url ?? null,
    };
  });
}

export async function addTaskComment(taskId: string, content: string): Promise<void> {
  const { error } = await supabase.rpc("add_task_comment", {
    p_task_id: taskId,
    p_content: content,
  });
  rpcError(error);
}

export async function updateTaskComment(commentId: string, content: string): Promise<void> {
  const { error } = await supabase.rpc("update_task_comment", {
    p_comment_id: commentId,
    p_content: content,
  });
  rpcError(error);
}

export async function deleteTaskComment(commentId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_task_comment", { p_comment_id: commentId });
  rpcError(error);
}

/** Renders @mentions without delivering notifications yet. */
export function mentionSegments(content: string): { text: string; mention: boolean }[] {
  return content
    .split(/(@[\p{L}][\p{L}\d._-]*)/gu)
    .filter(Boolean)
    .map((text) => ({ text, mention: text.startsWith("@") }));
}

/* ---------------- attachments ---------------- */

export interface AttachmentRow {
  id: string;
  fileName: string;
  storagePath: string;
  mimeType: string | null;
  fileSize: number | null;
  createdAt: string;
  uploadedByMembershipId: string | null;
}

const BUCKET = "task-attachments";

export async function fetchTaskAttachments(taskId: string): Promise<AttachmentRow[]> {
  const { data, error } = await supabase
    .from("task_attachments")
    .select("id, file_name, storage_path, mime_type, file_size, created_at, uploaded_by_membership_id")
    .eq("task_id", taskId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((a) => ({
    id: a.id,
    fileName: a.file_name,
    storagePath: a.storage_path,
    mimeType: a.mime_type,
    fileSize: a.file_size,
    createdAt: a.created_at,
    uploadedByMembershipId: a.uploaded_by_membership_id,
  }));
}

export async function uploadTaskAttachment(task: TaskRow, file: File): Promise<void> {
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(-120);
  const path = `${task.organizationId}/${task.id}/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, file.type ? { upsert: false, contentType: file.type } : { upsert: false });
  if (uploadError) throw new Error(uploadError.message);

  const { error } = await supabase.rpc("register_task_attachment", {
    p_task_id: task.id,
    p_file_name: file.name,
    p_storage_path: path,
    p_file_size: file.size,
    ...(file.type ? { p_mime_type: file.type } : {}),
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
}

/** Private bucket: downloads always go through a short-lived signed URL. */
export async function signedAttachmentUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 60);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function deleteTaskAttachment(attachment: AttachmentRow): Promise<void> {
  const { error } = await supabase.rpc("delete_task_attachment", {
    p_attachment_id: attachment.id,
  });
  rpcError(error);
  await supabase.storage.from(BUCKET).remove([attachment.storagePath]);
}

/* ---------------- sections ---------------- */

export async function deleteProjectSection(
  sectionId: string,
  moveToSectionId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc(
    "delete_project_section",
    args<Database["public"]["Functions"]["delete_project_section"]["Args"]>({
      p_section_id: sectionId,
      p_move_to_section_id: moveToSectionId,
    }),
  );
  rpcError(error);
}

/* ---------------- activity ---------------- */

export interface TaskActivityRow {
  id: string;
  action: string | null;
  createdAt: string;
  actorName: string | null;
}

export async function fetchTaskActivity(taskId: string): Promise<TaskActivityRow[]> {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, action, created_at, actor_membership_id")
    .eq("entity_type", "task")
    .eq("entity_id", taskId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);

  const actorIds = [
    ...new Set((data ?? []).map((r) => r.actor_membership_id).filter(Boolean) as string[]),
  ];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const { data: actors } = await supabase
      .from("organization_memberships")
      .select("id, profiles!inner(full_name, display_name, email)")
      .in("id", actorIds);
    for (const a of (actors ?? []) as unknown as {
      id: string;
      profiles: { full_name: string; display_name: string | null; email?: string | null };
    }[]) {
      names.set(a.id, personName(a.profiles, "Member"));
    }
  }
  return (data ?? []).map((r) => ({
    id: r.id,
    action: r.action,
    createdAt: r.created_at,
    actorName: r.actor_membership_id ? (names.get(r.actor_membership_id) ?? null) : null,
  }));
}

export const TASK_ACTION_LABEL: Record<string, string> = {
  task_created: "created this task",
  subtask_created: "added a subtask",
  task_updated: "updated the task",
  task_status_changed: "changed the status",
  task_completed: "completed the task",
  task_reopened: "reopened the task",
  task_deleted: "deleted the task",
  task_assignee_added: "updated assignees",
  task_assignee_removed: "removed an assignee",
  task_section_changed: "moved the task",
  task_priority_changed: "changed the priority",
  task_dates_changed: "changed the dates",
  task_estimate_changed: "changed the estimate",
  comment_added: "commented",
  attachment_added: "added an attachment",
  dependency_added: "added a dependency",
  dependency_removed: "removed a dependency",
};

/* ---------------- tracked time (own entries only) ---------------- */

/**
 * Tracked time is always derived from time_entries; there is no stored
 * tracked-hours column. RLS keeps other people's entries out of reach, so this
 * only ever returns what the signed-in person is allowed to see.
 */
export async function fetchTaskTrackedSeconds(taskId: string): Promise<number> {
  const { data, error } = await supabase
    .from("time_entries")
    .select("duration_seconds")
    .eq("task_id", taskId)
    .is("deleted_at", null);
  if (error) return 0;
  return (data ?? []).reduce((sum, r) => sum + Number(r.duration_seconds ?? 0), 0);
}
