import { addDays, differenceInCalendarDays } from "date-fns";
import { getDb, mutate, uid } from "./store";
import type {
  AuditType,
  Client,
  Database,
  Expense,
  ID,
  Invoice,
  InvoiceItem,
  Member,
  PlannerAssignment,
  Project,
  SavedReport,
  Task,
  TimeEntry,
  TimeOffRequest,
  WorkspaceSettings,
} from "./types";
import { isoDate, parseDate, weekStartOf } from "../format";
import { entryRate, projectStats } from "../calc";

const WS = "ws_1";
const now = () => new Date().toISOString();

function log(
  draft: Database,
  type: AuditType,
  actorId: ID,
  message: string,
  extra: Partial<{ memberId: ID; projectId: ID; taskId: ID; timeEntryId: ID }> = {},
) {
  draft.auditLogs.unshift({
    id: uid("al"),
    workspaceId: WS,
    type,
    actorId,
    memberId: extra.memberId ?? null,
    projectId: extra.projectId ?? null,
    taskId: extra.taskId ?? null,
    timeEntryId: extra.timeEntryId ?? null,
    message,
    createdAt: now(),
  });
}

function projectName(draft: Database, projectId: ID | null) {
  return draft.projects.find((p) => p.id === projectId)?.name ?? "No project";
}

/* -------------------------------------------------------------- timers -- */

export interface StartTimerInput {
  memberId: ID;
  projectId: ID | null;
  taskId: ID | null;
  note: string;
}

export function budgetBlocked(projectId: ID | null): string | null {
  if (!projectId) return null;
  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project || !project.budgetPreventTracking || project.budgetType === "none") return null;
  const stats = projectStats(db, project);
  if (stats.budgetPct >= 100) {
    return `Tracking is blocked: ${project.name} has reached 100% of its budget.`;
  }
  return null;
}

export function startTimer(input: StartTimerInput) {
  const blocked = budgetBlocked(input.projectId);
  if (blocked) return { ok: false as const, error: blocked };
  mutate((draft) => {
    stopTimerDraft(draft, input.memberId, input.memberId);
    draft.activeTimers.push({
      id: uid("at"),
      workspaceId: WS,
      memberId: input.memberId,
      projectId: input.projectId,
      taskId: input.taskId,
      note: input.note,
      startedAt: now(),
    });
    log(draft, "timer_started", input.memberId, `Started timer on ${projectName(draft, input.projectId)}`, {
      memberId: input.memberId,
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.taskId ? { taskId: input.taskId } : {}),
    });
  });
  return { ok: true as const };
}

function stopTimerDraft(draft: Database, memberId: ID, actorId: ID, reason?: string) {
  const timer = draft.activeTimers.find((t) => t.memberId === memberId);
  if (!timer) return null;
  draft.activeTimers = draft.activeTimers.filter((t) => t.id !== timer.id);
  const start = new Date(timer.startedAt);
  const seconds = Math.max(60, Math.floor((Date.now() - start.getTime()) / 1000));
  const project = draft.projects.find((p) => p.id === timer.projectId);
  const task = draft.tasks.find((t) => t.id === timer.taskId);
  const entry: TimeEntry = {
    id: uid("te"),
    workspaceId: WS,
    memberId,
    projectId: timer.projectId,
    taskId: timer.taskId,
    date: isoDate(start),
    startAt: timer.startedAt,
    endAt: now(),
    seconds,
    note: timer.note,
    source: "timer",
    billable: project ? project.billingMethod !== "non_billable" && (task?.billable ?? true) : false,
    invoiced: false,
    invoiceId: null,
    locked: false,
    createdAt: now(),
    updatedAt: now(),
  };
  draft.timeEntries.push(entry);
  log(
    draft,
    reason ? "timer_stopped_by_admin" : "timer_stopped",
    actorId,
    reason
      ? `Stopped ${draft.members.find((m) => m.id === memberId)?.name}'s timer — ${reason}`
      : `Stopped timer on ${projectName(draft, timer.projectId)}`,
    {
      memberId,
      ...(timer.projectId ? { projectId: timer.projectId } : {}),
      ...(timer.taskId ? { taskId: timer.taskId } : {}),
      timeEntryId: entry.id,
    },
  );
  return entry;
}

export function stopTimer(memberId: ID, actorId: ID = memberId, reason?: string) {
  mutate((draft) => {
    stopTimerDraft(draft, memberId, actorId, reason);
  });
}

export function updateTimer(memberId: ID, patch: Partial<{ note: string; projectId: ID | null; taskId: ID | null }>) {
  mutate((draft) => {
    const timer = draft.activeTimers.find((t) => t.memberId === memberId);
    if (timer) Object.assign(timer, patch);
  });
}

/* --------------------------------------------------------- time entries -- */

export type TimeEntryInput = Omit<
  TimeEntry,
  "id" | "workspaceId" | "createdAt" | "updatedAt" | "invoiced" | "invoiceId" | "locked"
>;

export function addTimeEntry(input: TimeEntryInput, actorId: ID) {
  const blocked = budgetBlocked(input.projectId);
  if (blocked) return { ok: false as const, error: blocked };
  mutate((draft) => {
    const entry: TimeEntry = {
      ...input,
      id: uid("te"),
      workspaceId: WS,
      invoiced: false,
      invoiceId: null,
      locked: false,
      createdAt: now(),
      updatedAt: now(),
    };
    draft.timeEntries.push(entry);
    log(draft, "time_created", actorId, `Added ${(entry.seconds / 3600).toFixed(2)}h to ${projectName(draft, entry.projectId)}`, {
      memberId: entry.memberId,
      ...(entry.projectId ? { projectId: entry.projectId } : {}),
      ...(entry.taskId ? { taskId: entry.taskId } : {}),
      timeEntryId: entry.id,
    });
  });
  return { ok: true as const };
}

export function updateTimeEntry(id: ID, patch: Partial<TimeEntry>, actorId: ID) {
  mutate((draft) => {
    const entry = draft.timeEntries.find((e) => e.id === id);
    if (!entry) return;
    Object.assign(entry, patch, { updatedAt: now() });
    log(draft, "time_edited", actorId, `Edited time entry on ${projectName(draft, entry.projectId)}`, {
      memberId: entry.memberId,
      ...(entry.projectId ? { projectId: entry.projectId } : {}),
      timeEntryId: entry.id,
    });
  });
}

export function deleteTimeEntry(id: ID, actorId: ID) {
  mutate((draft) => {
    const entry = draft.timeEntries.find((e) => e.id === id);
    if (!entry) return;
    draft.timeEntries = draft.timeEntries.filter((e) => e.id !== id);
    log(draft, "time_deleted", actorId, `Deleted time entry on ${projectName(draft, entry.projectId)}`, {
      memberId: entry.memberId,
      ...(entry.projectId ? { projectId: entry.projectId } : {}),
    });
  });
}

/* -------------------------------------------------------------- clients -- */

export function createClient(input: Partial<Client> & { name: string }) {
  const id = uid("c");
  mutate((draft) => {
    draft.clients.push({
      id,
      workspaceId: WS,
      name: input.name,
      email: input.email ?? "",
      company: input.company ?? input.name,
      address: input.address ?? "",
      taxNumber: input.taxNumber ?? "",
      defaultDiscount: input.defaultDiscount ?? 0,
      defaultTax: input.defaultTax ?? draft.settings.billing.defaultTax,
      notes: input.notes ?? "",
      favorite: false,
      budgetType: input.budgetType ?? "none",
      budgetLimit: input.budgetLimit ?? null,
      archived: false,
    });
  });
  return id;
}

export function updateClient(id: ID, patch: Partial<Client>) {
  mutate((draft) => {
    const client = draft.clients.find((c) => c.id === id);
    if (client) Object.assign(client, patch);
  });
}

export function deleteClient(id: ID) {
  mutate((draft) => {
    draft.clients = draft.clients.filter((c) => c.id !== id);
    draft.projects.forEach((p) => {
      if (p.clientId === id) p.clientId = null;
    });
  });
}

/* ------------------------------------------------------------- projects -- */

export function createProject(input: Partial<Project> & { name: string }, memberIds: ID[] = []) {
  const id = uid("p");
  mutate((draft) => {
    draft.projects.push({
      id,
      workspaceId: WS,
      clientId: input.clientId ?? null,
      name: input.name,
      code: input.name.slice(0, 3).toUpperCase(),
      color: input.color ?? "#4f46e5",
      billingMethod: input.billingMethod ?? "non_billable",
      projectRate: input.projectRate ?? null,
      fixedFee: input.fixedFee ?? null,
      estimateHours: input.estimateHours ?? null,
      budgetType: input.budgetType ?? "none",
      budgetLimit: input.budgetLimit ?? null,
      budgetReset: input.budgetReset ?? "never",
      budgetIncludesExpenses: input.budgetIncludesExpenses ?? false,
      budgetVisibleToMembers: input.budgetVisibleToMembers ?? true,
      budgetPreventTracking: input.budgetPreventTracking ?? false,
      budgetThresholds: input.budgetThresholds ?? [75, 90, 100],
      favorite: false,
      archived: false,
      source: "internal",
      externalId: null,
      externalUrl: null,
      integrationConnectionId: null,
      createdAt: now(),
    });
    memberIds.forEach((memberId) => {
      draft.projectMembers.push({ id: uid("pm"), projectId: id, memberId, rate: null });
    });
  });
  return id;
}

export function updateProject(id: ID, patch: Partial<Project>, actorId: ID = "m_1") {
  mutate((draft) => {
    const project = draft.projects.find((p) => p.id === id);
    if (!project) return;
    const budgetChanged =
      ("budgetLimit" in patch && patch.budgetLimit !== project.budgetLimit) ||
      ("budgetType" in patch && patch.budgetType !== project.budgetType);
    Object.assign(project, patch);
    if (budgetChanged) {
      log(draft, "budget_changed", actorId, `Budget updated for ${project.name}`, { projectId: id });
    }
  });
}

export function setProjectMembers(projectId: ID, memberIds: ID[]) {
  mutate((draft) => {
    draft.projectMembers = draft.projectMembers.filter((pm) => pm.projectId !== projectId);
    memberIds.forEach((memberId) => {
      draft.projectMembers.push({ id: uid("pm"), projectId, memberId, rate: null });
    });
  });
}

export function deleteProject(id: ID) {
  mutate((draft) => {
    draft.projects = draft.projects.filter((p) => p.id !== id);
    draft.projectMembers = draft.projectMembers.filter((pm) => pm.projectId !== id);
    draft.tasks = draft.tasks.filter((t) => t.projectId !== id);
    draft.timeEntries = draft.timeEntries.filter((e) => e.projectId !== id);
  });
}

/* ---------------------------------------------------------------- tasks -- */

export function createTask(input: Partial<Task> & { title: string; projectId: ID }) {
  const id = uid("t");
  mutate((draft) => {
    const project = draft.projects.find((p) => p.id === input.projectId);
    draft.tasks.push({
      id,
      workspaceId: WS,
      projectId: input.projectId,
      title: input.title,
      section: input.section ?? "General",
      status: input.status ?? "todo",
      estimateHours: input.estimateHours ?? null,
      billable: input.billable ?? project?.billingMethod !== "non_billable",
      customRate: input.customRate ?? null,
      tags: input.tags ?? [],
      assigneeIds: input.assigneeIds ?? [],
      createdAt: now(),
      completedAt: null,
      source: "internal",
      externalId: null,
      externalUrl: null,
      order: draft.tasks.filter((t) => t.projectId === input.projectId).length,
    });
  });
  return id;
}

export function updateTask(id: ID, patch: Partial<Task>, actorId: ID = "m_1") {
  mutate((draft) => {
    const task = draft.tasks.find((t) => t.id === id);
    if (!task) return;
    const estimateChanged = "estimateHours" in patch && patch.estimateHours !== task.estimateHours;
    if (patch.status === "done" && task.status !== "done") patch.completedAt = now();
    if (patch.status && patch.status !== "done") patch.completedAt = null;
    Object.assign(task, patch);
    if (estimateChanged) {
      log(draft, "estimate_changed", actorId, `Estimate for "${task.title}" set to ${task.estimateHours ?? 0}h`, {
        projectId: task.projectId,
        taskId: task.id,
      });
    } else {
      log(draft, "task_changed", actorId, `Updated task "${task.title}"`, {
        projectId: task.projectId,
        taskId: task.id,
      });
    }
  });
}

export function deleteTask(id: ID) {
  mutate((draft) => {
    draft.tasks = draft.tasks.filter((t) => t.id !== id);
    draft.timeEntries.forEach((e) => {
      if (e.taskId === id) e.taskId = null;
    });
  });
}

/* ----------------------------------------------------------- timesheets -- */

export function submitTimesheet(memberId: ID, weekStart: string) {
  mutate((draft) => {
    let sheet = draft.timesheets.find((t) => t.memberId === memberId && t.weekStart === weekStart);
    if (!sheet) {
      sheet = {
        id: uid("ts"),
        workspaceId: WS,
        memberId,
        weekStart,
        status: "draft",
        submittedAt: null,
        reviewedAt: null,
        reviewerId: null,
        rejectionReason: null,
      };
      draft.timesheets.push(sheet);
    }
    sheet.status = "submitted";
    sheet.submittedAt = now();
    sheet.rejectionReason = null;
    log(draft, "approval", memberId, `Submitted timesheet for week of ${weekStart}`, { memberId });
  });
}

export function reviewTimesheet(
  memberId: ID,
  weekStart: string,
  decision: "approved" | "rejected",
  actorId: ID,
  reason?: string,
) {
  mutate((draft) => {
    let sheet = draft.timesheets.find((t) => t.memberId === memberId && t.weekStart === weekStart);
    if (!sheet) {
      sheet = {
        id: uid("ts"),
        workspaceId: WS,
        memberId,
        weekStart,
        status: "submitted",
        submittedAt: now(),
        reviewedAt: null,
        reviewerId: null,
        rejectionReason: null,
      };
      draft.timesheets.push(sheet);
    }
    sheet.status = decision;
    sheet.reviewedAt = now();
    sheet.reviewerId = actorId;
    sheet.rejectionReason = decision === "rejected" ? (reason ?? "") : null;
    draft.timeEntries.forEach((e) => {
      if (e.memberId === memberId && isoDate(weekStartOf(e.date)) === weekStart) {
        e.locked = decision === "approved";
      }
    });
    log(
      draft,
      decision === "approved" ? "approval" : "rejection",
      actorId,
      `${decision === "approved" ? "Approved" : "Rejected"} timesheet for ${draft.members.find((m) => m.id === memberId)?.name} (week of ${weekStart})`,
      { memberId },
    );
  });
}

/* ------------------------------------------------------------ timecards -- */

function todayCard(draft: Database, memberId: ID) {
  const date = isoDate(new Date());
  let card = draft.timecards.find((c) => c.memberId === memberId && c.date === date);
  if (!card) {
    card = { id: uid("tc"), workspaceId: WS, memberId, date, clockIn: null, clockOut: null, breaks: [] };
    draft.timecards.push(card);
  }
  return card;
}

export function clockIn(memberId: ID) {
  mutate((draft) => {
    const card = todayCard(draft, memberId);
    card.clockIn = card.clockIn ?? now();
    card.clockOut = null;
  });
}

export function clockOut(memberId: ID) {
  mutate((draft) => {
    const card = todayCard(draft, memberId);
    card.breaks.forEach((b) => {
      if (!b.end) b.end = now();
    });
    card.clockOut = now();
  });
}

export function startBreak(memberId: ID) {
  mutate((draft) => {
    const card = todayCard(draft, memberId);
    if (!card.breaks.some((b) => !b.end)) card.breaks.push({ id: uid("br"), start: now(), end: null });
  });
}

export function endBreak(memberId: ID) {
  mutate((draft) => {
    const card = todayCard(draft, memberId);
    const open = card.breaks.find((b) => !b.end);
    if (open) open.end = now();
  });
}

/* ------------------------------------------------------------- time off -- */

export function createTimeOff(input: Partial<TimeOffRequest> & { memberId: ID; typeId: ID; startDate: string; endDate: string }) {
  mutate((draft) => {
    draft.timeOffRequests.push({
      id: uid("tor"),
      workspaceId: WS,
      memberId: input.memberId,
      typeId: input.typeId,
      startDate: input.startDate,
      endDate: input.endDate,
      portion: input.portion ?? "full",
      customHours: input.customHours ?? null,
      status: input.status ?? "pending",
      note: input.note ?? "",
      createdAt: now(),
    });
  });
}

export function reviewTimeOff(id: ID, status: "approved" | "rejected") {
  mutate((draft) => {
    const request = draft.timeOffRequests.find((r) => r.id === id);
    if (request) request.status = status;
  });
}

export function deleteTimeOff(id: ID) {
  mutate((draft) => {
    draft.timeOffRequests = draft.timeOffRequests.filter((r) => r.id !== id);
  });
}

/* -------------------------------------------------------------- planner -- */

export function createAssignment(input: Partial<PlannerAssignment> & { memberId: ID; startDate: string; endDate: string }) {
  mutate((draft) => {
    draft.plannerAssignments.push({
      id: uid("pa"),
      workspaceId: WS,
      memberId: input.memberId,
      kind: input.kind ?? "project",
      projectId: input.projectId ?? null,
      taskId: input.taskId ?? null,
      timeOffTypeId: input.timeOffTypeId ?? null,
      startDate: input.startDate,
      endDate: input.endDate,
      hoursPerDay: input.hoursPerDay ?? 4,
      note: input.note ?? "",
    });
  });
}

export function updateAssignment(id: ID, patch: Partial<PlannerAssignment>) {
  mutate((draft) => {
    const a = draft.plannerAssignments.find((x) => x.id === id);
    if (a) Object.assign(a, patch);
  });
}

export function deleteAssignment(id: ID) {
  mutate((draft) => {
    draft.plannerAssignments = draft.plannerAssignments.filter((a) => a.id !== id);
  });
}

/* ------------------------------------------------------------- expenses -- */

export function saveExpense(input: Partial<Expense> & { categoryId: ID; amount: number; date: string }, id?: ID) {
  mutate((draft) => {
    if (id) {
      const expense = draft.expenses.find((e) => e.id === id);
      if (expense) Object.assign(expense, input);
      return;
    }
    const created: Expense = {
      id: uid("ex"),
      workspaceId: WS,
      date: input.date,
      categoryId: input.categoryId,
      projectId: input.projectId ?? null,
      memberId: input.memberId ?? null,
      description: input.description ?? "",
      amount: input.amount,
      quantity: input.quantity ?? null,
      unitRate: input.unitRate ?? null,
      billable: input.billable ?? true,
      countAsCost: input.countAsCost ?? true,
      invoiced: false,
      invoiceId: null,
      receiptName: input.receiptName ?? null,
      createdAt: now(),
    };
    draft.expenses.push(created);
    log(draft, "expense_added", created.memberId ?? "m_1", `Added expense ${created.description || created.amount}`, {
      ...(created.projectId ? { projectId: created.projectId } : {}),
    });
  });
}

export function deleteExpense(id: ID) {
  mutate((draft) => {
    draft.expenses = draft.expenses.filter((e) => e.id !== id);
  });
}

/* ------------------------------------------------------------- invoices -- */

export interface InvoiceDraftInput {
  clientId: ID;
  projectIds: ID[];
  periodStart: string;
  periodEnd: string;
  includeTime: boolean;
  includeExpenses: boolean;
  groupBy: "project" | "member" | "task" | "date" | "category";
}

export function createInvoice(input: InvoiceDraftInput, actorId: ID) {
  const db = getDb();
  const id = uid("inv");
  const nextNumber = `INV-${1000 + db.invoices.length + 1}`;
  const client = db.clients.find((c) => c.id === input.clientId);

  const entries = db.timeEntries.filter(
    (e) =>
      input.includeTime &&
      e.billable &&
      !e.invoiced &&
      e.projectId &&
      input.projectIds.includes(e.projectId) &&
      e.date >= input.periodStart &&
      e.date <= input.periodEnd,
  );
  const expenses = db.expenses.filter(
    (e) =>
      input.includeExpenses &&
      e.billable &&
      !e.invoiced &&
      e.projectId &&
      input.projectIds.includes(e.projectId) &&
      e.date >= input.periodStart &&
      e.date <= input.periodEnd,
  );

  const groups = new Map<string, { label: string; seconds: number; amount: number }>();
  entries.forEach((e) => {
    const key =
      input.groupBy === "member"
        ? e.memberId
        : input.groupBy === "task"
          ? (e.taskId ?? "none")
          : input.groupBy === "date"
            ? e.date
            : (e.projectId ?? "none");
    const label =
      input.groupBy === "member"
        ? (db.members.find((m) => m.id === e.memberId)?.name ?? "Member")
        : input.groupBy === "task"
          ? (db.tasks.find((t) => t.id === e.taskId)?.title ?? "Unassigned time")
          : input.groupBy === "date"
            ? e.date
            : (db.projects.find((p) => p.id === e.projectId)?.name ?? "Project");
    const bucket = groups.get(key) ?? { label, seconds: 0, amount: 0 };
    bucket.seconds += e.seconds;
    bucket.amount += (e.seconds / 3600) * entryRate(db, e);
    groups.set(key, bucket);
  });

  const items: InvoiceItem[] = [];
  groups.forEach((g) => {
    const hours = Math.round((g.seconds / 3600) * 100) / 100;
    items.push({
      id: uid("ii"),
      invoiceId: id,
      description: `${g.label} — tracked time`,
      quantity: hours,
      rate: hours ? Math.round((g.amount / hours) * 100) / 100 : 0,
      kind: "time",
    });
  });
  expenses.forEach((e) => {
    items.push({
      id: uid("ii"),
      invoiceId: id,
      description: `${db.expenseCategories.find((c) => c.id === e.categoryId)?.name ?? "Expense"} — ${e.description}`,
      quantity: 1,
      rate: e.amount,
      kind: "expense",
    });
  });

  mutate((draft) => {
    const invoice: Invoice = {
      id,
      workspaceId: WS,
      number: nextNumber,
      clientId: input.clientId,
      projectIds: input.projectIds,
      issueDate: isoDate(new Date()),
      dueDate: isoDate(addDays(new Date(), draft.settings.billing.dueDays)),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      currency: draft.workspace.currency,
      taxRate: client?.defaultTax ?? draft.settings.billing.defaultTax,
      discountRate: client?.defaultDiscount ?? 0,
      reference: "",
      notes: `Payment due within ${draft.settings.billing.dueDays} days.`,
      status: "draft",
      createdAt: now(),
    };
    draft.invoices.unshift(invoice);
    draft.invoiceItems.push(...items);
    entries.forEach((e) => {
      const target = draft.timeEntries.find((x) => x.id === e.id);
      if (target) {
        target.invoiced = true;
        target.invoiceId = id;
        target.locked = true;
      }
    });
    expenses.forEach((e) => {
      const target = draft.expenses.find((x) => x.id === e.id);
      if (target) {
        target.invoiced = true;
        target.invoiceId = id;
      }
    });
    log(draft, "invoice_lock", actorId, `Created invoice ${nextNumber} and locked ${entries.length} time entries`, {});
  });

  return id;
}

export function updateInvoice(id: ID, patch: Partial<Invoice>) {
  mutate((draft) => {
    const invoice = draft.invoices.find((i) => i.id === id);
    if (invoice) Object.assign(invoice, patch);
  });
}

export function saveInvoiceItem(invoiceId: ID, item: Partial<InvoiceItem> & { id?: ID }) {
  mutate((draft) => {
    if (item.id) {
      const existing = draft.invoiceItems.find((i) => i.id === item.id);
      if (existing) Object.assign(existing, item);
      return;
    }
    draft.invoiceItems.push({
      id: uid("ii"),
      invoiceId,
      description: item.description ?? "New line item",
      quantity: item.quantity ?? 1,
      rate: item.rate ?? 0,
      kind: "manual",
    });
  });
}

export function deleteInvoiceItem(id: ID) {
  mutate((draft) => {
    draft.invoiceItems = draft.invoiceItems.filter((i) => i.id !== id);
  });
}

export function addPayment(invoiceId: ID, amount: number, date: string, note: string) {
  mutate((draft) => {
    draft.invoicePayments.push({ id: uid("ip"), invoiceId, amount, date, note });
    const invoice = draft.invoices.find((i) => i.id === invoiceId);
    if (invoice && invoice.status === "draft") invoice.status = "sent";
  });
}

export function voidInvoice(id: ID) {
  mutate((draft) => {
    const invoice = draft.invoices.find((i) => i.id === id);
    if (!invoice) return;
    invoice.status = "void";
    draft.timeEntries.forEach((e) => {
      if (e.invoiceId === id) {
        e.invoiced = false;
        e.invoiceId = null;
      }
    });
    draft.expenses.forEach((e) => {
      if (e.invoiceId === id) {
        e.invoiced = false;
        e.invoiceId = null;
      }
    });
  });
}

export function duplicateInvoice(id: ID) {
  const db = getDb();
  const source = db.invoices.find((i) => i.id === id);
  if (!source) return null;
  const newId = uid("inv");
  mutate((draft) => {
    draft.invoices.unshift({
      ...source,
      id: newId,
      number: `INV-${1000 + draft.invoices.length + 1}`,
      status: "draft",
      issueDate: isoDate(new Date()),
      createdAt: now(),
    });
    db.invoiceItems
      .filter((i) => i.invoiceId === id)
      .forEach((i) => draft.invoiceItems.push({ ...i, id: uid("ii"), invoiceId: newId }));
  });
  return newId;
}

export function deleteInvoice(id: ID) {
  mutate((draft) => {
    draft.invoices = draft.invoices.filter((i) => i.id !== id);
    draft.invoiceItems = draft.invoiceItems.filter((i) => i.invoiceId !== id);
    draft.invoicePayments = draft.invoicePayments.filter((p) => p.invoiceId !== id);
    draft.timeEntries.forEach((e) => {
      if (e.invoiceId === id) {
        e.invoiced = false;
        e.invoiceId = null;
      }
    });
  });
}

/* -------------------------------------------------------------- reports -- */

export function saveReport(report: SavedReport) {
  mutate((draft) => {
    const existing = draft.savedReports.find((r) => r.id === report.id);
    if (existing) Object.assign(existing, report);
    else draft.savedReports.push(report);
  });
}

export function createReport(name: string, folderId: ID | null, config: SavedReport["config"]) {
  const id = uid("sr");
  mutate((draft) => {
    draft.savedReports.push({ id, workspaceId: WS, name, folderId, config, createdAt: now() });
  });
  return id;
}

export function deleteReport(id: ID) {
  mutate((draft) => {
    draft.savedReports = draft.savedReports.filter((r) => r.id !== id);
  });
}

export function createFolder(name: string) {
  mutate((draft) => {
    draft.reportFolders.push({ id: uid("rf"), workspaceId: WS, name });
  });
}

/* ------------------------------------------------------------- members -- */

export function saveMember(input: Partial<Member> & { name: string; email: string }, id?: ID) {
  mutate((draft) => {
    if (id) {
      const member = draft.members.find((m) => m.id === id);
      if (member) Object.assign(member, input);
      return;
    }
    draft.members.push({
      id: uid("m"),
      workspaceId: WS,
      name: input.name,
      email: input.email,
      role: input.role ?? "member",
      memberType: input.memberType ?? "employee",
      teamGroupId: input.teamGroupId ?? null,
      weeklyCapacity: input.weeklyCapacity ?? 40,
      billableRate: input.billableRate ?? 100,
      costRate: input.costRate ?? 50,
      status: "active",
      color: input.color ?? "#4f46e5",
    });
  });
}

/* ------------------------------------------------------------ settings -- */

export function updateSettings(patch: (s: WorkspaceSettings) => void) {
  mutate((draft) => patch(draft.settings));
}

export function updateWorkspace(patch: Partial<Database["workspace"]>) {
  mutate((draft) => Object.assign(draft.workspace, patch));
}

export function daysBetween(a: string, b: string) {
  return differenceInCalendarDays(parseDate(b), parseDate(a)) + 1;
}
