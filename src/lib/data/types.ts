// Domain model for the Chronoly time-tracking workspace.
// Entity shapes mirror a relational schema so the local repository can be
// swapped for a hosted database without touching UI code.

export type ID = string;

export type Role = "owner" | "admin" | "supervisor" | "member" | "limited";
export type MemberType = "employee" | "contractor";
export type MemberStatus = "active" | "invited" | "archived";

export interface Workspace {
  id: ID;
  name: string;
  timezone: string;
  currency: string;
  dateFormat: string;
  weekStart: 0 | 1;
  address: string;
  email: string;
}

export interface Member {
  id: ID;
  workspaceId: ID;
  name: string;
  email: string;
  role: Role;
  memberType: MemberType;
  teamGroupId: ID | null;
  weeklyCapacity: number;
  billableRate: number;
  costRate: number;
  status: MemberStatus;
  color: string;
}

export interface TeamGroup {
  id: ID;
  workspaceId: ID;
  name: string;
}

export interface Client {
  id: ID;
  workspaceId: ID;
  name: string;
  email: string;
  company: string;
  address: string;
  taxNumber: string;
  defaultDiscount: number;
  defaultTax: number;
  notes: string;
  favorite: boolean;
  budgetType: BudgetType;
  budgetLimit: number | null;
  archived: boolean;
}

export type BillingMethod =
  | "non_billable"
  | "project_rate"
  | "member_rate"
  | "fixed_fee";

export type BudgetType = "none" | "hours" | "money";
export type BudgetReset =
  | "never"
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly";

export type SourceKind = "internal" | "integration";

export interface Project {
  id: ID;
  workspaceId: ID;
  clientId: ID | null;
  name: string;
  code: string;
  color: string;
  billingMethod: BillingMethod;
  projectRate: number | null;
  fixedFee: number | null;
  estimateHours: number | null;
  budgetType: BudgetType;
  budgetLimit: number | null;
  budgetReset: BudgetReset;
  budgetIncludesExpenses: boolean;
  budgetVisibleToMembers: boolean;
  budgetPreventTracking: boolean;
  budgetThresholds: number[];
  favorite: boolean;
  archived: boolean;
  source: SourceKind;
  externalId: string | null;
  externalUrl: string | null;
  integrationConnectionId: ID | null;
  createdAt: string;
}

export interface ProjectMember {
  id: ID;
  projectId: ID;
  memberId: ID;
  rate: number | null;
}

export type TaskStatus = "todo" | "in_progress" | "done";

export interface Task {
  id: ID;
  workspaceId: ID;
  projectId: ID;
  title: string;
  section: string;
  status: TaskStatus;
  estimateHours: number | null;
  billable: boolean;
  customRate: number | null;
  tags: string[];
  assigneeIds: ID[];
  createdAt: string;
  completedAt: string | null;
  source: SourceKind;
  externalId: string | null;
  externalUrl: string | null;
  order: number;
}

export type TimeSource = "timer" | "manual" | "integration";

export interface TimeEntry {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  projectId: ID | null;
  taskId: ID | null;
  date: string; // yyyy-MM-dd
  startAt: string | null;
  endAt: string | null;
  seconds: number;
  note: string;
  source: TimeSource;
  billable: boolean;
  invoiced: boolean;
  invoiceId: ID | null;
  locked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveTimer {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  projectId: ID | null;
  taskId: ID | null;
  note: string;
  startedAt: string;
}

export type AuditType =
  | "time_created"
  | "time_edited"
  | "time_deleted"
  | "timer_started"
  | "timer_stopped"
  | "timer_stopped_by_admin"
  | "estimate_changed"
  | "budget_changed"
  | "task_changed"
  | "approval"
  | "rejection"
  | "invoice_lock"
  | "expense_added"
  | "budget_reached";

export interface AuditLog {
  id: ID;
  workspaceId: ID;
  type: AuditType;
  actorId: ID;
  memberId: ID | null;
  projectId: ID | null;
  taskId: ID | null;
  timeEntryId: ID | null;
  message: string;
  createdAt: string;
}

export type TimesheetStatus = "draft" | "submitted" | "approved" | "rejected";

export interface Timesheet {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  weekStart: string;
  status: TimesheetStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewerId: ID | null;
  rejectionReason: string | null;
}

export interface Timecard {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  date: string;
  clockIn: string | null;
  clockOut: string | null;
  breaks: { id: ID; start: string; end: string | null }[];
}

export type TimeOffKind = "vacation" | "sick" | "personal" | "holiday";
export type TimeOffStatus = "pending" | "approved" | "rejected";

export interface TimeOffType {
  id: ID;
  workspaceId: ID;
  name: string;
  kind: TimeOffKind;
  color: string;
  paid: boolean;
}

export interface TimeOffAllocation {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  typeId: ID;
  periodYear: number;
  totalDays: number;
  accrual: "yearly" | "monthly" | "quarterly";
  carryOverDays: number;
}

export interface TimeOffRequest {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  typeId: ID;
  startDate: string;
  endDate: string;
  portion: "full" | "three_quarter" | "half" | "quarter" | "custom";
  customHours: number | null;
  status: TimeOffStatus;
  note: string;
  createdAt: string;
}

export type AssignmentKind = "project" | "task" | "time_off";

export interface PlannerAssignment {
  id: ID;
  workspaceId: ID;
  memberId: ID;
  kind: AssignmentKind;
  projectId: ID | null;
  taskId: ID | null;
  timeOffTypeId: ID | null;
  startDate: string;
  endDate: string;
  hoursPerDay: number;
  note: string;
}

export interface ExpenseCategory {
  id: ID;
  workspaceId: ID;
  name: string;
  unitRate: number | null;
  unitLabel: string | null;
}

export interface Expense {
  id: ID;
  workspaceId: ID;
  date: string;
  categoryId: ID;
  projectId: ID | null;
  memberId: ID | null;
  description: string;
  amount: number;
  quantity: number | null;
  unitRate: number | null;
  billable: boolean;
  countAsCost: boolean;
  invoiced: boolean;
  invoiceId: ID | null;
  receiptName: string | null;
  createdAt: string;
}

export type InvoiceStatus =
  | "draft"
  | "sent"
  | "paid"
  | "partially_paid"
  | "void";

export interface Invoice {
  id: ID;
  workspaceId: ID;
  number: string;
  clientId: ID;
  projectIds: ID[];
  issueDate: string;
  dueDate: string;
  periodStart: string | null;
  periodEnd: string | null;
  currency: string;
  taxRate: number;
  discountRate: number;
  reference: string;
  notes: string;
  status: InvoiceStatus;
  createdAt: string;
}

export interface InvoiceItem {
  id: ID;
  invoiceId: ID;
  description: string;
  quantity: number;
  rate: number;
  kind: "time" | "expense" | "manual";
}

export interface InvoicePayment {
  id: ID;
  invoiceId: ID;
  date: string;
  amount: number;
  note: string;
}

export interface ReportFolder {
  id: ID;
  workspaceId: ID;
  name: string;
}

export type PeriodPreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "custom";

export interface ReportConfig {
  columns: string[];
  groupBy: string[];
  period: PeriodPreset;
  customStart: string | null;
  customEnd: string | null;
  filters: {
    memberIds: ID[];
    clientIds: ID[];
    projectIds: ID[];
    teamGroupIds: ID[];
    billable: "all" | "billable" | "non_billable";
  };
  formatting: {
    negativeProfit: boolean;
    budgetOver90: boolean;
    overtime: boolean;
  };
  settings: {
    timeFormat: "hm" | "clock" | "decimal";
    rounding: 0 | 5 | 10 | 15 | 30;
  };
  schedule: { frequency: "none" | "daily" | "weekly" | "monthly"; email: string };
}

export interface SavedReport {
  id: ID;
  workspaceId: ID;
  name: string;
  folderId: ID | null;
  config: ReportConfig;
  createdAt: string;
}

export type AppKey =
  | "clients"
  | "invoices"
  | "expenses"
  | "timecards"
  | "timeoff"
  | "planner";

export interface WorkspaceSettings {
  workspaceId: ID;
  apps: Record<AppKey, boolean>;
  tracking: {
    allowWithoutTask: boolean;
    requireEstimate: boolean;
    preventAfterEstimate: boolean;
    maxDailyHours: number | null;
    maxWeeklyHours: number | null;
    autoStopHours: number | null;
    normalDayMin: number;
    normalDayMax: number;
  };
  team: {
    approvalsEnabled: boolean;
    editWindowDays: number | null;
  };
  billing: {
    defaultTax: number;
    dueDays: number;
    rounding: 0 | 5 | 10 | 15 | 30;
  };
  demo: { activeMemberId: ID };
}

export interface IntegrationConnection {
  id: ID;
  workspaceId: ID;
  provider: string;
  status: "not_connected" | "connected";
}

export interface Database {
  version: number;
  workspace: Workspace;
  settings: WorkspaceSettings;
  teamGroups: TeamGroup[];
  members: Member[];
  clients: Client[];
  projects: Project[];
  projectMembers: ProjectMember[];
  tasks: Task[];
  timeEntries: TimeEntry[];
  activeTimers: ActiveTimer[];
  auditLogs: AuditLog[];
  timesheets: Timesheet[];
  timecards: Timecard[];
  timeOffTypes: TimeOffType[];
  timeOffAllocations: TimeOffAllocation[];
  timeOffRequests: TimeOffRequest[];
  plannerAssignments: PlannerAssignment[];
  expenseCategories: ExpenseCategory[];
  expenses: Expense[];
  invoices: Invoice[];
  invoiceItems: InvoiceItem[];
  invoicePayments: InvoicePayment[];
  reportFolders: ReportFolder[];
  savedReports: SavedReport[];
  integrations: IntegrationConnection[];
}
