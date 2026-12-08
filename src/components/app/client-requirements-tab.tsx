import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, GitMerge, Inbox, Mail, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { FiltersMenu } from "@/components/app/filters-menu";
import { NewTaskAssigneePicker } from "@/components/app/task-assignee-picker";
import { checkProjectClientEmails } from "@/lib/gmail/gmail.functions";
import {
  canReviewClientRequirements,
  fetchClientEmails,
  fetchClientRequirements,
  fetchEmailWatch,
  fetchProjectTaskTitles,
  resolveClientRequirement,
  saveClientEmails,
  type ClientRequirementRow,
} from "@/lib/client-requirements/api";
import {
  MAX_CLIENT_EMAILS,
  normalizeClientEmails,
  REQUIREMENT_KIND_LABEL,
  REQUIREMENT_KINDS,
  type RequirementKind,
  type RequirementStatus,
} from "@/lib/client-requirements/logic";
import { fetchProjectSections } from "@/lib/projects/api";
import { addTaskComment, createTask, TASK_PRIORITIES, TASK_PRIORITY_LABEL, type TaskPriority } from "@/lib/tasks/api";

const STATUS_LABEL: Record<RequirementStatus, string> = { new: "New", accepted: "Accepted", merged: "Merged", dismissed: "Dismissed" };
const STATUS_TONE: Record<RequirementStatus, "primary" | "success" | "neutral"> = { new: "primary", accepted: "success", merged: "success", dismissed: "neutral" };
const KIND_TONE: Record<RequirementKind, "primary" | "danger" | "neutral" | "warning"> = {
  feature: "primary", bug: "danger", feedback: "neutral", change: "warning", question: "neutral",
};

export const requirementsKey = (projectId: string) => ["client-requirements", projectId] as const;

interface ProjectLite { id: string; organizationId: string; workspaceId: string }

export function ClientRequirementsTab({ project, canManageMembers }: { project: ProjectLite; canManageMembers: boolean }) {
  const queryClient = useQueryClient();
  const reviewQuery = useQuery({ queryKey: ["client-req-review", project.id], queryFn: () => canReviewClientRequirements(project.id) });
  const canReview = reviewQuery.data ?? false;
  const list = useQuery({ queryKey: requirementsKey(project.id), queryFn: () => fetchClientRequirements(project.id) });
  const [status, setStatus] = useState<RequirementStatus | "all">("all");
  const [kind, setKind] = useState<RequirementKind | "all">("all");
  const [accepting, setAccepting] = useState<ClientRequirementRow | null>(null);
  const [merging, setMerging] = useState<ClientRequirementRow | null>(null);
  const [viewing, setViewing] = useState<ClientRequirementRow | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: requirementsKey(project.id) });
    void queryClient.invalidateQueries({ queryKey: ["client-req-count", project.id] });
    void queryClient.invalidateQueries({ queryKey: ["my-new-client-requirements"] });
    void queryClient.invalidateQueries({ queryKey: ["project-tasks", project.id] });
  };
  const dismiss = useMutation({
    mutationFn: (id: string) => resolveClientRequirement(id, "dismissed"),
    onSuccess: () => { refresh(); toast.success("Dismissed"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reopen = useMutation({
    mutationFn: (id: string) => resolveClientRequirement(id, "new"),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = useMemo(
    () => (list.data ?? []).filter((r) => (status === "all" || r.status === status) && (kind === "all" || r.kind === kind)),
    [list.data, status, kind],
  );
  const activeCount = Number(status !== "all") + Number(kind !== "all");

  return (
    <div className="space-y-3">
      <ClientEmailsPanel projectId={project.id} canEdit={canReview} onChecked={refresh} />
      <Panel
        title="Client requirements"
        actions={
          <FiltersMenu activeCount={activeCount} onReset={() => { setStatus("all"); setKind("all"); }}>
            <Select value={status} onValueChange={(v) => setStatus(v as RequirementStatus | "all")}>
              <SelectTrigger aria-label="Filter by status" className="h-8 text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any status</SelectItem>
                {(Object.keys(STATUS_LABEL) as RequirementStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={kind} onValueChange={(v) => setKind(v as RequirementKind | "all")}>
              <SelectTrigger aria-label="Filter by type" className="h-8 text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any type</SelectItem>
                {REQUIREMENT_KINDS.map((k) => <SelectItem key={k} value={k}>{REQUIREMENT_KIND_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </FiltersMenu>
        }
        bodyClassName="p-0"
      >
        {list.isLoading ? <p className="p-3 text-[12px] text-muted-foreground">Loading…</p> : null}
        {list.error ? <p role="alert" className="p-3 text-[12px] text-destructive">{list.error.message}</p> : null}
        {list.data && rows.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-5 w-5" />}
            title={list.data.length ? "Nothing matches these filters" : "No client requirements yet"}
            description={list.data.length ? "Clear the filters to see everything." : "Requests, bugs and feedback from the client's emails will appear here."}
          />
        ) : null}
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge tone={KIND_TONE[r.kind]}>{REQUIREMENT_KIND_LABEL[r.kind]}</StatusBadge>
                  <StatusBadge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</StatusBadge>
                  {r.needsSorting && r.status === "new" ? <StatusBadge tone="warning">Needs sorting</StatusBadge> : null}
                  <span className="truncate text-[13px] font-medium">{r.title}</span>
                </div>
                {r.summary ? <p className="text-[12px] text-muted-foreground">{r.summary}</p> : null}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  {r.source ? <span>{r.source.fromEmail} · {new Date(r.source.receivedAt).toLocaleDateString()}</span> : null}
                  <button type="button" className="underline-offset-2 hover:underline" onClick={() => setViewing(r)}>View email</button>
                </div>
              </div>
              {canReview ? (
                <div className="flex shrink-0 items-start gap-1">
                  {r.status === "new" ? (
                    <>
                      <Button size="sm" className="h-7 gap-1" onClick={() => setAccepting(r)}><Check className="h-3.5 w-3.5" />Accept</Button>
                      <Button size="sm" variant="outline" className="h-7 gap-1" onClick={() => setMerging(r)}><GitMerge className="h-3.5 w-3.5" />Merge</Button>
                      <Button size="sm" variant="ghost" className="h-7 gap-1" disabled={dismiss.isPending} onClick={() => dismiss.mutate(r.id)}><X className="h-3.5 w-3.5" />Dismiss</Button>
                    </>
                  ) : r.status === "dismissed" ? (
                    <Button size="sm" variant="ghost" className="h-7" disabled={reopen.isPending} onClick={() => reopen.mutate(r.id)}>Reopen</Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
      {accepting ? (
        <AcceptDialog requirement={accepting} project={project} canManageMembers={canManageMembers}
          onClose={() => setAccepting(null)} onDone={() => { setAccepting(null); refresh(); }} />
      ) : null}
      {merging ? (
        <MergeDialog requirement={merging} projectId={project.id} onClose={() => setMerging(null)} onDone={() => { setMerging(null); refresh(); }} />
      ) : null}
      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{viewing?.source?.subject || "Client email"}</DialogTitle></DialogHeader>
          <div className="space-y-2 text-[12px]">
            <p className="text-muted-foreground">{viewing?.source?.fromEmail}{viewing?.source ? ` · ${new Date(viewing.source.receivedAt).toLocaleString()}` : ""}</p>
            {viewing?.quote ? <blockquote className="border-l-2 border-primary pl-2 italic">{viewing.quote}</blockquote> : null}
            <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted p-2 font-sans">{viewing?.source?.excerpt ?? ""}</pre>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ClientEmailsPanel({ projectId, canEdit, onChecked }: { projectId: string; canEdit: boolean; onChecked: () => void }) {
  const queryClient = useQueryClient();
  const emails = useQuery({ queryKey: ["client-emails", projectId], queryFn: () => fetchClientEmails(projectId) });
  const watch = useQuery({ queryKey: ["client-email-watch", projectId], queryFn: () => fetchEmailWatch(projectId) });
  const [draft, setDraft] = useState<string[]>([]);
  useEffect(() => { if (emails.data) setDraft(emails.data); }, [emails.data]);
  const check = useServerFn(checkProjectClientEmails);
  const save = useMutation({
    mutationFn: async () => {
      const { emails: cleaned, error } = normalizeClientEmails(draft);
      if (error) throw new Error(error);
      await saveClientEmails(projectId, cleaned);
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["client-emails", projectId] }); toast.success("Client emails saved"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const checkNow = useMutation({
    mutationFn: () => check({ data: { projectId } }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["client-email-watch", projectId] });
      onChecked();
      if (r.status === "not_connected") toast.error("The project owner hasn't connected Gmail yet (Settings → Connected email).");
      else if (r.status === "reconnect_required") toast.error("The project owner needs to reconnect Gmail in Settings.");
      else if (r.status === "error") toast.error("Could not check emails right now. Try again later.");
      else toast.success(r.created ? `${r.created} new requirement${r.created === 1 ? "" : "s"} found` : "No new client requirements");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const dirty = JSON.stringify(draft) !== JSON.stringify(emails.data ?? []);
  const validation = normalizeClientEmails(draft).error;

  return (
    <Panel
      title="Client emails"
      actions={canEdit ? (
        <Button size="sm" variant="outline" className="h-7 gap-1" disabled={checkNow.isPending || !(emails.data?.length)} onClick={() => checkNow.mutate()}>
          <RefreshCw className={`h-3.5 w-3.5 ${checkNow.isPending ? "animate-spin" : ""}`} />Check now
        </Button>
      ) : null}
      bodyClassName="space-y-2 p-3"
    >
      <p className="text-[12px] text-muted-foreground">
        Emails from these addresses to the project owner's Gmail are read every hour and turned into requirements.
        {watch.data?.lastCheckedAt ? ` Last checked ${new Date(watch.data.lastCheckedAt).toLocaleString()}.` : " Not checked yet."}
      </p>
      {watch.data?.lastError ? <p role="alert" className="text-[12px] text-destructive">{watch.data.lastError}</p> : null}
      {canEdit ? (
        <div className="space-y-2">
          {draft.map((email, i) => (
            <div key={i} className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <Input aria-label={`Client email ${i + 1}`} value={email} className="h-8 max-w-sm text-[13px]" placeholder="client@company.com"
                onChange={(e) => setDraft(draft.map((d, j) => (j === i ? e.target.value : d)))} />
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remove client email ${i + 1}`}
                onClick={() => setDraft(draft.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            {draft.length < MAX_CLIENT_EMAILS ? (
              <Button size="sm" variant="outline" className="h-7" onClick={() => setDraft([...draft, ""])}>Add email</Button>
            ) : null}
            {dirty ? (
              <Button size="sm" className="h-7" disabled={save.isPending || Boolean(validation)} onClick={() => save.mutate()}>Save</Button>
            ) : null}
            {dirty && validation ? <span className="text-[11px] text-destructive">{validation}</span> : null}
          </div>
        </div>
      ) : (
        <p className="text-[13px]">{emails.data?.length ? emails.data.join(", ") : "No client emails added yet."}</p>
      )}
    </Panel>
  );
}

function AcceptDialog({ requirement, project, canManageMembers, onClose, onDone }: {
  requirement: ClientRequirementRow; project: ProjectLite; canManageMembers: boolean; onClose: () => void; onDone: () => void;
}) {
  const sections = useQuery({ queryKey: ["project-sections", project.id], queryFn: () => fetchProjectSections(project.id) });
  const [title, setTitle] = useState(requirement.title);
  const [description, setDescription] = useState(
    [requirement.summary, requirement.quote ? `Client wrote: "${requirement.quote}"` : "", requirement.source ? `From ${requirement.source.fromEmail}` : ""]
      .filter(Boolean).join("\n\n"),
  );
  const [sectionId, setSectionId] = useState<string>("none");
  const [priority, setPriority] = useState<TaskPriority>(requirement.kind === "bug" ? "high" : "normal");
  const [assignees, setAssignees] = useState<string[]>([]);
  const accept = useMutation({
    mutationFn: async () => {
      const taskId = await createTask(project.id, {
        title: title.trim(), description, sectionId: sectionId === "none" ? null : sectionId, priority, assigneeIds: assignees,
      });
      await resolveClientRequirement(requirement.id, "accepted", taskId);
    },
    onSuccess: () => { toast.success("Task created"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Create task from requirement</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor="req-title">Title</Label>
            <Input id="req-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="req-desc">Description</Label>
            <Textarea id="req-desc" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label>Section</Label>
              <Select value={sectionId} onValueChange={setSectionId}>
                <SelectTrigger aria-label="Section"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No section</SelectItem>
                  {(sections.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select></div>
            <div className="space-y-1"><Label>Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                <SelectTrigger aria-label="Priority"><SelectValue /></SelectTrigger>
                <SelectContent>{TASK_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{TASK_PRIORITY_LABEL[p]}</SelectItem>)}</SelectContent>
              </Select></div>
          </div>
          <div className="space-y-1"><Label>Assignees</Label>
            <NewTaskAssigneePicker projectId={project.id} organizationId={project.organizationId} workspaceId={project.workspaceId}
              selected={assignees} canManageMembers={canManageMembers} onChange={setAssignees} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!title.trim() || accept.isPending} onClick={() => accept.mutate()}>{accept.isPending ? "Creating…" : "Create task"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MergeDialog({ requirement, projectId, onClose, onDone }: { requirement: ClientRequirementRow; projectId: string; onClose: () => void; onDone: () => void }) {
  const tasks = useQuery({ queryKey: ["project-task-titles", projectId], queryFn: () => fetchProjectTaskTitles(projectId) });
  const [taskId, setTaskId] = useState<string>("");
  const merge = useMutation({
    mutationFn: async () => {
      const note = [`Client ${REQUIREMENT_KIND_LABEL[requirement.kind].toLowerCase()}: ${requirement.title}`, requirement.summary,
        requirement.quote ? `"${requirement.quote}"` : "", requirement.source ? `— ${requirement.source.fromEmail}` : ""].filter(Boolean).join("\n");
      await addTaskComment(taskId, note);
      await resolveClientRequirement(requirement.id, "merged", taskId);
    },
    onSuccess: () => { toast.success("Added to task"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add to an existing task</DialogTitle></DialogHeader>
        <p className="text-[12px] text-muted-foreground">The requirement is added to the task as a comment.</p>
        <Select value={taskId} onValueChange={setTaskId}>
          <SelectTrigger aria-label="Task"><SelectValue placeholder="Choose a task" /></SelectTrigger>
          <SelectContent>{(tasks.data ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>)}</SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!taskId || merge.isPending} onClick={() => merge.mutate()}>Add to task</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
