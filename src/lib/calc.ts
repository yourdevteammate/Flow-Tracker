import { addDays, differenceInCalendarDays, isWithinInterval } from "date-fns";
import type {
  Database,
  Expense,
  ID,
  Invoice,
  Member,
  Project,
  Task,
  TimeEntry,
} from "./data/types";
import { isoDate, parseDate, weekStartOf } from "./format";

export interface Range {
  start: Date;
  end: Date;
}

export const inRange = (date: string, range?: Range) =>
  !range || isWithinInterval(parseDate(date), { start: range.start, end: range.end });

export function entriesIn(db: Database, range?: Range, filter?: (e: TimeEntry) => boolean) {
  return db.timeEntries.filter((e) => inRange(e.date, range) && (!filter || filter(e)));
}

export const sumSeconds = (entries: TimeEntry[]) => entries.reduce((a, e) => a + e.seconds, 0);

export const billableSeconds = (entries: TimeEntry[]) =>
  entries.filter((e) => e.billable).reduce((a, e) => a + e.seconds, 0);

/** Hourly billable rate that applies to a single entry. */
export function entryRate(db: Database, entry: TimeEntry): number {
  if (!entry.billable || !entry.projectId) return 0;
  const project = db.projects.find((p) => p.id === entry.projectId);
  if (!project || project.billingMethod === "non_billable") return 0;
  const task = entry.taskId ? db.tasks.find((t) => t.id === entry.taskId) : undefined;
  if (task && !task.billable) return 0;
  if (task?.customRate != null) return task.customRate;
  if (project.billingMethod === "project_rate") return project.projectRate ?? 0;
  if (project.billingMethod === "member_rate") {
    const pm = db.projectMembers.find(
      (x) => x.projectId === project.id && x.memberId === entry.memberId,
    );
    if (pm?.rate != null) return pm.rate;
    return db.members.find((m) => m.id === entry.memberId)?.billableRate ?? 0;
  }
  return 0; // fixed fee revenue is not per-hour
}

export function entryRevenue(db: Database, entry: TimeEntry) {
  return (entry.seconds / 3600) * entryRate(db, entry);
}

export function entryCost(db: Database, entry: TimeEntry) {
  const member = db.members.find((m) => m.id === entry.memberId);
  return (entry.seconds / 3600) * (member?.costRate ?? 0);
}

export function revenueOf(db: Database, entries: TimeEntry[]) {
  return entries.reduce((a, e) => a + entryRevenue(db, e), 0);
}

export function costOf(db: Database, entries: TimeEntry[]) {
  return entries.reduce((a, e) => a + entryCost(db, e), 0);
}

export function expenseCost(expenses: Expense[]) {
  return expenses.filter((e) => e.countAsCost).reduce((a, e) => a + e.amount, 0);
}

export interface ProjectStats {
  seconds: number;
  billableSeconds: number;
  nonBillableSeconds: number;
  revenue: number;
  cost: number;
  profit: number;
  expenses: number;
  billableExpenses: number;
  budgetUsed: number;
  budgetLimit: number | null;
  budgetPct: number;
  estimateHours: number | null;
  uninvoiced: number;
}

export function projectStats(db: Database, project: Project, range?: Range): ProjectStats {
  const entries = entriesIn(db, range, (e) => e.projectId === project.id);
  const expenses = db.expenses.filter(
    (e) => e.projectId === project.id && inRange(e.date, range),
  );
  const seconds = sumSeconds(entries);
  const bill = billableSeconds(entries);
  const timeRevenue =
    project.billingMethod === "fixed_fee" ? (project.fixedFee ?? 0) : revenueOf(db, entries);
  const billableExpenses = expenses.filter((e) => e.billable).reduce((a, e) => a + e.amount, 0);
  const cost = costOf(db, entries) + expenseCost(expenses);
  const revenue = timeRevenue + billableExpenses;
  const budgetUsed =
    project.budgetType === "hours"
      ? seconds / 3600
      : timeRevenue + (project.budgetIncludesExpenses ? expenses.reduce((a, e) => a + e.amount, 0) : 0);
  const uninvoiced =
    entries.filter((e) => e.billable && !e.invoiced).reduce((a, e) => a + entryRevenue(db, e), 0) +
    expenses.filter((e) => e.billable && !e.invoiced).reduce((a, e) => a + e.amount, 0);

  return {
    seconds,
    billableSeconds: bill,
    nonBillableSeconds: seconds - bill,
    revenue,
    cost,
    profit: revenue - cost,
    expenses: expenses.reduce((a, e) => a + e.amount, 0),
    billableExpenses,
    budgetUsed,
    budgetLimit: project.budgetLimit,
    budgetPct:
      project.budgetType === "none" || !project.budgetLimit
        ? 0
        : (budgetUsed / project.budgetLimit) * 100,
    estimateHours: project.estimateHours,
    uninvoiced,
  };
}

export function taskStats(db: Database, task: Task) {
  const entries = db.timeEntries.filter((e) => e.taskId === task.id);
  const seconds = sumSeconds(entries);
  const estimate = (task.estimateHours ?? 0) * 3600;
  return {
    seconds,
    estimateSeconds: estimate,
    remaining: estimate ? estimate - seconds : 0,
    overtime: estimate && seconds > estimate ? seconds - estimate : 0,
    pct: estimate ? (seconds / estimate) * 100 : 0,
  };
}

export function clientStats(db: Database, clientId: ID, range?: Range) {
  const projects = db.projects.filter((p) => p.clientId === clientId);
  const base = projects.map((p) => projectStats(db, p, range));
  const total = base.reduce(
    (acc, s) => ({
      seconds: acc.seconds + s.seconds,
      billableSeconds: acc.billableSeconds + s.billableSeconds,
      revenue: acc.revenue + s.revenue,
      cost: acc.cost + s.cost,
      expenses: acc.expenses + s.expenses,
      uninvoiced: acc.uninvoiced + s.uninvoiced,
      budgetUsed: acc.budgetUsed + (s.budgetLimit ? s.budgetUsed : 0),
    }),
    { seconds: 0, billableSeconds: 0, revenue: 0, cost: 0, expenses: 0, uninvoiced: 0, budgetUsed: 0 },
  );
  return { ...total, profit: total.revenue - total.cost, projects };
}

/** Available capacity in hours for a member in a week, minus approved time off. */
export function weeklyCapacity(db: Database, member: Member, weekStart: Date) {
  const daily = member.weeklyCapacity / 5;
  let off = 0;
  for (let i = 0; i < 5; i++) {
    const day = isoDate(addDays(weekStart, i));
    const request = db.timeOffRequests.find(
      (r) => r.memberId === member.id && r.status === "approved" && day >= r.startDate && day <= r.endDate,
    );
    if (request) {
      const factor =
        request.portion === "full"
          ? 1
          : request.portion === "three_quarter"
            ? 0.75
            : request.portion === "half"
              ? 0.5
              : request.portion === "quarter"
                ? 0.25
                : 0;
      off += request.portion === "custom" ? (request.customHours ?? 0) : daily * factor;
    }
  }
  return Math.max(0, member.weeklyCapacity - off);
}

export function plannedHours(db: Database, memberId: ID, weekStart: Date) {
  const weekEnd = addDays(weekStart, 6);
  return db.plannerAssignments
    .filter((a) => a.memberId === memberId)
    .reduce((total, a) => {
      const start = parseDate(a.startDate);
      const end = parseDate(a.endDate);
      let hours = 0;
      for (let d = 0; d < 7; d++) {
        const day = addDays(weekStart, d);
        if (day >= start && day <= end && day.getDay() !== 0 && day.getDay() !== 6) {
          hours += a.hoursPerDay;
        }
      }
      void differenceInCalendarDays;
      return total + hours;
    }, 0);
}

export function utilization(db: Database, member: Member, weekStart: Date) {
  const entries = db.timeEntries.filter(
    (e) => e.memberId === member.id && weekStartOf(e.date).getTime() === weekStart.getTime(),
  );
  const capacity = weeklyCapacity(db, member, weekStart);
  const tracked = sumSeconds(entries) / 3600;
  const billable = billableSeconds(entries) / 3600;
  return {
    tracked,
    billable,
    capacity,
    pct: capacity ? (tracked / capacity) * 100 : 0,
    billablePct: capacity ? (billable / capacity) * 100 : 0,
    cost: costOf(db, entries),
    revenue: revenueOf(db, entries),
  };
}

export function invoiceTotals(db: Database, invoice: Invoice) {
  const items = db.invoiceItems.filter((i) => i.invoiceId === invoice.id);
  const subtotal = items.reduce((a, i) => a + i.quantity * i.rate, 0);
  const discount = subtotal * (invoice.discountRate / 100);
  const taxed = subtotal - discount;
  const tax = taxed * (invoice.taxRate / 100);
  const total = taxed + tax;
  const paid = db.invoicePayments
    .filter((p) => p.invoiceId === invoice.id)
    .reduce((a, p) => a + p.amount, 0);
  return { subtotal, discount, tax, total, paid, due: Math.max(0, total - paid), items };
}

export function invoiceDisplayStatus(db: Database, invoice: Invoice) {
  if (invoice.status === "draft" || invoice.status === "void" || invoice.status === "paid") {
    return invoice.status;
  }
  const { due, paid } = invoiceTotals(db, invoice);
  if (due <= 0.01) return "paid";
  if (paid > 0) return "partially_paid";
  if (parseDate(invoice.dueDate) < new Date()) return "overdue";
  return "sent";
}

export function timeOffBalance(db: Database, memberId: ID, typeId: ID) {
  const alloc = db.timeOffAllocations.find(
    (a) => a.memberId === memberId && a.typeId === typeId,
  );
  const requests = db.timeOffRequests.filter(
    (r) => r.memberId === memberId && r.typeId === typeId,
  );
  const days = (r: (typeof requests)[number]) =>
    differenceInCalendarDays(parseDate(r.endDate), parseDate(r.startDate)) + 1;
  const used = requests.filter((r) => r.status === "approved").reduce((a, r) => a + days(r), 0);
  const pending = requests.filter((r) => r.status === "pending").reduce((a, r) => a + days(r), 0);
  const allocated = (alloc?.totalDays ?? 0) + (alloc?.carryOverDays ?? 0);
  return { allocated, used, pending, available: allocated - used - pending };
}

export function timecardTotals(card: {
  clockIn: string | null;
  clockOut: string | null;
  breaks: { start: string; end: string | null }[];
}) {
  if (!card.clockIn) return { worked: 0, breakSeconds: 0 };
  const end = card.clockOut ? new Date(card.clockOut).getTime() : Date.now();
  const gross = (end - new Date(card.clockIn).getTime()) / 1000;
  const breakSeconds = card.breaks.reduce((a, b) => {
    const bEnd = b.end ? new Date(b.end).getTime() : Date.now();
    return a + Math.max(0, (bEnd - new Date(b.start).getTime()) / 1000);
  }, 0);
  return { worked: Math.max(0, gross - breakSeconds), breakSeconds };
}

export function runningSeconds(startedAt: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
}
