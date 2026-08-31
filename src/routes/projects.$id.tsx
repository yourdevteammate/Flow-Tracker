import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  BudgetProgress,
  ConfirmDialog,
  EmptyState,
  KeyValue,
  LockBadge,
  PageHeader,
  Panel,
  StatusBadge,
  UserAvatar,
} from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import {
  createTask,
  deleteProject,
  deleteTask,
  setProjectMembers,
  updateProject,
  updateTask,
} from "@/lib/data/actions";
import { projectStats, taskStats, sumSeconds } from "@/lib/calc";
import { formatDuration, formatMoney } from "@/lib/format";
import type { BillingMethod, BudgetType, TaskStatus } from "@/lib/data/types";
import { billingLabel } from "./projects.index";

export const Route = createFileRoute("/projects/$id")({
  head: () => ({
    meta: [
      { title: "Project detail — tasks, time and budget" },
      {
        name: "description",
        content: "Task board, tracked time, team rates and budget controls for a single project.",
      },
      { property: "og:title", content: "Project detail — tasks, time and budget" },
      {
        property: "og:description",
        content: "Task board, tracked time, team rates and budget controls for a single project.",
      },
    ],
  }),
  component: ProjectDetail,
});

function ProjectDetail() {
  const { id } = Route.useParams();
  const { db, currency, perms } = useWorkspace();
  const project = db.projects.find((p) => p.id === id);

  if (!project) {
    return (
      <div className="p-6">
        <EmptyState
          title="Project not found"
          description="It may have been deleted."
          action={
            <Link to="/projects" className="text-xs font-medium text-primary hover:underline">
              Back to projects
            </Link>
          }
        />
      </div>
    );
  }

  const stats = projectStats(db, project);
  const client = db.clients.find((c) => c.id === project.clientId);

  return (
    <div>
      <PageHeader
        title={project.name}
        subtitle={
          <span className="flex items-center gap-2">
            <Link to="/projects" className="inline-flex items-center gap-1 hover:underline">
              <ArrowLeft className="h-3 w-3" /> Projects
            </Link>
            <span>· {client?.name ?? "Internal"}</span>
            <span>· {billingLabel(project.billingMethod)}</span>
            {project.archived ? <StatusBadge tone="neutral">Archived</StatusBadge> : null}
          </span>
        }
        actions={
          perms.canManageProjects ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => {
                updateProject(project.id, { archived: !project.archived });
                toast.success(project.archived ? "Project restored" : "Project archived");
              }}
            >
              {project.archived ? "Restore" : "Archive"}
            </Button>
          ) : null
        }
      />

      <div className="space-y-4 p-4">
        <Panel bodyClassName="grid grid-cols-2 gap-4 p-3 md:grid-cols-6">
          <KeyValue label="Tracked" value={formatDuration(stats.seconds)} />
          <KeyValue label="Billable" value={formatDuration(stats.billableSeconds)} />
          {perms.canSeeFinancials ? (
            <>
              <KeyValue label="Amount" value={formatMoney(stats.revenue, currency)} />
              <KeyValue label="Cost" value={formatMoney(stats.cost + stats.expenses, currency)} />
              <KeyValue
                label="Profit"
                value={
                  <span className={stats.profit < 0 ? "text-destructive" : ""}>
                    {formatMoney(stats.profit, currency)}
                  </span>
                }
              />
            </>
          ) : null}
          <div>
            <div className="text-[11px] tracking-wide text-muted-foreground uppercase">Budget</div>
            <div className="mt-1">
              <BudgetProgress
                used={stats.budgetUsed}
                limit={stats.budgetLimit}
                type={project.budgetType}
                currency={currency}
              />
            </div>
          </div>
        </Panel>

        <Tabs defaultValue="tasks">
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="tasks" className="text-xs">
              Tasks
            </TabsTrigger>
            <TabsTrigger value="time" className="text-xs">
              Time
            </TabsTrigger>
            <TabsTrigger value="team" className="text-xs">
              Team
            </TabsTrigger>
            {perms.canManageProjects ? (
              <TabsTrigger value="settings" className="text-xs">
                Settings
              </TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent value="tasks">
            <TasksTab projectId={project.id} />
          </TabsContent>
          <TabsContent value="time">
            <TimeTab projectId={project.id} />
          </TabsContent>
          <TabsContent value="team">
            <TeamTab projectId={project.id} />
          </TabsContent>
          <TabsContent value="settings">
            <SettingsTab projectId={project.id} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function TasksTab({ projectId }: { projectId: string }) {
  const { db, perms } = useWorkspace();
  const [title, setTitle] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const tasks = db.tasks.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order);
  const sections = [...new Set(tasks.map((t) => t.section || "Tasks"))];

  return (
    <Panel
      title="Tasks"
      bodyClassName="p-0"
      actions={
        perms.canManageProjects ? (
          <div className="flex gap-1.5">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New task title"
              className="h-6 w-[190px] text-[11px]"
              onKeyDown={(e) => {
                if (e.key === "Enter" && title.trim()) {
                  createTask({ title: title.trim(), projectId });
                  setTitle("");
                }
              }}
            />
            <Button
              size="sm"
              className="h-6 gap-1 px-2 text-[11px]"
              onClick={() => {
                if (!title.trim()) return;
                createTask({ title: title.trim(), projectId });
                setTitle("");
                toast.success("Task added");
              }}
            >
              <Plus className="h-3 w-3" /> Add
            </Button>
          </div>
        ) : null
      }
    >
      {tasks.length === 0 ? (
        <EmptyState title="No tasks yet" description="Add tasks so the team can track against them." />
      ) : (
        sections.map((section) => (
          <div key={section}>
            <div className="border-b border-border bg-muted/40 px-3 py-1.5 text-[11px] font-semibold tracking-wide uppercase">
              {section}
            </div>
            <table className="w-full text-[13px]">
              <tbody>
                {tasks
                  .filter((t) => (t.section || "Tasks") === section)
                  .map((task) => {
                    const s = taskStats(db, task);
                    return (
                      <tr key={task.id} className="group border-b border-border last:border-0">
                        <td className="data-cell w-[26px]">
                          <Checkbox
                            checked={task.status === "done"}
                            onCheckedChange={(v) =>
                              updateTask(task.id, { status: v ? "done" : "todo" })
                            }
                          />
                        </td>
                        <td className="data-cell">
                          <span className={task.status === "done" ? "text-muted-foreground line-through" : ""}>
                            {task.title}
                          </span>
                        </td>
                        <td className="data-cell w-[120px]">
                          <Select
                            value={task.status}
                            onValueChange={(v) => updateTask(task.id, { status: v as TaskStatus })}
                          >
                            <SelectTrigger className="h-6 text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="todo">To do</SelectItem>
                              <SelectItem value="in_progress">In progress</SelectItem>
                              <SelectItem value="done">Done</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="data-cell w-[130px] text-right">
                          <Input
                            defaultValue={task.estimateHours ?? ""}
                            placeholder="Estimate h"
                            className="num h-6 text-right text-[11px]"
                            onBlur={(e) =>
                              updateTask(task.id, {
                                estimateHours: e.target.value ? Number(e.target.value) : null,
                              })
                            }
                          />
                        </td>
                        <td className="data-cell num w-[90px] text-right">
                          {formatDuration(s.seconds)}
                          {task.estimateHours ? (
                            <span
                              className={`ml-1 text-[11px] ${
                                s.seconds / 3600 > task.estimateHours ? "text-destructive" : "text-muted-foreground"
                              }`}
                            >
                              /{task.estimateHours}h
                            </span>
                          ) : null}
                        </td>
                        <td className="data-cell w-[110px]">
                          {!task.billable ? <StatusBadge tone="neutral">Non-billable</StatusBadge> : null}
                        </td>
                        <td className="data-cell w-[40px] text-right">
                          {perms.canManageProjects ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 opacity-0 group-hover:opacity-100"
                              onClick={() => setConfirm(task.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ))
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete task?"
        description="Time already tracked on this task stays in reports but loses its task label."
        onConfirm={() => {
          if (confirm) deleteTask(confirm);
          setConfirm(null);
          toast.success("Task deleted");
        }}
      />
    </Panel>
  );
}

function TimeTab({ projectId }: { projectId: string }) {
  const { db } = useWorkspace();
  const entries = db.timeEntries
    .filter((e) => e.projectId === projectId)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60);

  return (
    <Panel
      title="Recent time"
      bodyClassName="p-0"
      actions={<span className="num text-xs font-semibold">{formatDuration(sumSeconds(entries))}</span>}
    >
      {entries.length === 0 ? (
        <EmptyState title="No time tracked on this project yet" />
      ) : (
        <table className="w-full text-[13px]">
          <tbody>
            {entries.map((e) => {
              const member = db.members.find((m) => m.id === e.memberId)!;
              const task = db.tasks.find((t) => t.id === e.taskId);
              return (
                <tr key={e.id} className="border-b border-border last:border-0">
                  <td className="data-cell w-[110px] text-muted-foreground">
                    {format(new Date(`${e.date}T12:00`), "EEE, MMM d")}
                  </td>
                  <td className="data-cell w-[190px]">
                    <div className="flex items-center gap-2">
                      <UserAvatar name={member.name} color={member.color} size={20} />
                      <span className="truncate">{member.name}</span>
                    </div>
                  </td>
                  <td className="data-cell truncate">{task?.title ?? e.note ?? "—"}</td>
                  <td className="data-cell w-[110px]">
                    {e.invoiced ? <LockBadge reason="Invoiced" /> : null}
                    {!e.billable ? <StatusBadge tone="neutral">Non-billable</StatusBadge> : null}
                  </td>
                  <td className="data-cell num w-[80px] text-right font-medium">
                    {formatDuration(e.seconds)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function TeamTab({ projectId }: { projectId: string }) {
  const { db, currency, perms } = useWorkspace();
  const assigned = db.projectMembers.filter((pm) => pm.projectId === projectId);

  return (
    <Panel title="Project team" bodyClassName="p-0">
      <table className="w-full text-[13px]">
        <tbody>
          {db.members.map((m) => {
            const link = assigned.find((pm) => pm.memberId === m.id);
            const entries = db.timeEntries.filter((e) => e.projectId === projectId && e.memberId === m.id);
            return (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="data-cell w-[36px]">
                  <Checkbox
                    checked={!!link}
                    disabled={!perms.canManageProjects}
                    onCheckedChange={(v) => {
                      const ids = assigned.map((pm) => pm.memberId).filter((id) => id !== m.id);
                      setProjectMembers(projectId, v ? [...ids, m.id] : ids);
                    }}
                  />
                </td>
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} color={m.color} size={20} />
                    <span>{m.name}</span>
                  </div>
                </td>
                <td className="data-cell text-muted-foreground">{m.memberType}</td>
                {perms.canSeeFinancials ? (
                  <td className="data-cell num w-[150px] text-right text-muted-foreground">
                    {formatMoney(link?.rate ?? m.billableRate, currency)}/h
                  </td>
                ) : null}
                <td className="data-cell num w-[90px] text-right font-medium">
                  {formatDuration(sumSeconds(entries))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function SettingsTab({ projectId }: { projectId: string }) {
  const { db } = useWorkspace();
  const project = db.projects.find((p) => p.id === projectId)!;
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Billing" bodyClassName="space-y-3 p-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Billing method</Label>
          <Select
            value={project.billingMethod}
            onValueChange={(v) => updateProject(projectId, { billingMethod: v as BillingMethod })}
          >
            <SelectTrigger className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="non_billable">Non-billable</SelectItem>
              <SelectItem value="project_rate">Project rate</SelectItem>
              <SelectItem value="member_rate">Member rates</SelectItem>
              <SelectItem value="fixed_fee">Fixed fee</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {project.billingMethod === "project_rate" ? (
          <div className="space-y-1.5">
            <Label className="text-xs">Hourly project rate</Label>
            <Input
              className="h-8"
              defaultValue={project.projectRate ?? ""}
              onBlur={(e) => updateProject(projectId, { projectRate: Number(e.target.value) || null })}
            />
          </div>
        ) : null}
        {project.billingMethod === "fixed_fee" ? (
          <div className="space-y-1.5">
            <Label className="text-xs">Fixed fee</Label>
            <Input
              className="h-8"
              defaultValue={project.fixedFee ?? ""}
              onBlur={(e) => updateProject(projectId, { fixedFee: Number(e.target.value) || null })}
            />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label className="text-xs">Client</Label>
          <Select
            value={project.clientId ?? "internal"}
            onValueChange={(v) => updateProject(projectId, { clientId: v === "internal" ? null : v })}
          >
            <SelectTrigger className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="internal">Internal</SelectItem>
              {db.clients.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Panel>

      <Panel title="Budget & estimates" bodyClassName="space-y-3 p-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Budget type</Label>
            <Select
              value={project.budgetType}
              onValueChange={(v) => updateProject(projectId, { budgetType: v as BudgetType })}
            >
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No budget</SelectItem>
                <SelectItem value="hours">Hours</SelectItem>
                <SelectItem value="money">Money</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Limit</Label>
            <Input
              className="h-8"
              defaultValue={project.budgetLimit ?? ""}
              onBlur={(e) => updateProject(projectId, { budgetLimit: Number(e.target.value) || null })}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Total estimate (hours)</Label>
          <Input
            className="h-8"
            defaultValue={project.estimateHours ?? ""}
            onBlur={(e) => updateProject(projectId, { estimateHours: Number(e.target.value) || null })}
          />
        </div>
        <label className="flex items-center justify-between text-xs">
          Include expenses in budget
          <Switch
            checked={project.budgetIncludesExpenses}
            onCheckedChange={(v) => updateProject(projectId, { budgetIncludesExpenses: v })}
          />
        </label>
        <label className="flex items-center justify-between text-xs">
          Visible to members
          <Switch
            checked={project.budgetVisibleToMembers}
            onCheckedChange={(v) => updateProject(projectId, { budgetVisibleToMembers: v })}
          />
        </label>
        <label className="flex items-center justify-between text-xs">
          Stop tracking when budget is reached
          <Switch
            checked={project.budgetPreventTracking}
            onCheckedChange={(v) => updateProject(projectId, { budgetPreventTracking: v })}
          />
        </label>
      </Panel>

      <Panel title="Danger zone" bodyClassName="flex items-center justify-between gap-3 p-3">
        <p className="text-xs text-muted-foreground">
          Deleting a project removes its tasks and unlinks tracked time.
        </p>
        <Button variant="destructive" size="sm" className="h-7 text-xs" onClick={() => setConfirm(true)}>
          Delete project
        </Button>
      </Panel>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this project?"
        description="This cannot be undone."
        onConfirm={() => {
          deleteProject(projectId);
          toast.success("Project deleted");
          window.history.back();
        }}
      />
    </div>
  );
}
