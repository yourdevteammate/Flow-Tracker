import { addDays, format, startOfWeek, subDays } from "date-fns";
import type {
  Database,
  Expense,
  Invoice,
  InvoiceItem,
  InvoicePayment,
  Member,
  PlannerAssignment,
  Project,
  ProjectMember,
  Task,
  TimeEntry,
  Timesheet,
  Timecard,
  TimeOffRequest,
} from "./types";

// Deterministic PRNG so the demo dataset is stable across reloads.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const nowIso = () => new Date().toISOString();

const INTEGRATIONS = [
  "Asana",
  "ClickUp",
  "Jira",
  "Linear",
  "Monday.com",
  "Trello",
  "Notion",
  "Basecamp",
  "GitHub",
  "GitLab",
  "Todoist",
  "Google Calendar",
  "Outlook Calendar",
  "QuickBooks",
  "Xero",
  "Zapier",
  "Make",
];

export const INTEGRATION_CATALOG: { name: string; category: string }[] = [
  { name: "Asana", category: "Project management" },
  { name: "ClickUp", category: "Project management" },
  { name: "Jira", category: "Issue tracking" },
  { name: "Linear", category: "Issue tracking" },
  { name: "Monday.com", category: "Project management" },
  { name: "Trello", category: "Project management" },
  { name: "Notion", category: "Docs" },
  { name: "Basecamp", category: "Project management" },
  { name: "GitHub", category: "Development" },
  { name: "GitLab", category: "Development" },
  { name: "Todoist", category: "Tasks" },
  { name: "Google Calendar", category: "Calendar" },
  { name: "Outlook Calendar", category: "Calendar" },
  { name: "QuickBooks", category: "Accounting" },
  { name: "Xero", category: "Accounting" },
  { name: "Zapier", category: "Automation" },
  { name: "Make", category: "Automation" },
];

export function buildSeed(): Database {
  const rand = rng(20260831);
  const today = new Date();
  const wsId = "ws_1";

  const teamGroups = [
    { id: "tg_design", workspaceId: wsId, name: "Design" },
    { id: "tg_eng", workspaceId: wsId, name: "Engineering" },
    { id: "tg_ops", workspaceId: wsId, name: "Operations" },
  ];

  const memberSeed: Array<Omit<Member, "workspaceId">> = [
    {
      id: "m_1",
      name: "Alina Petrov",
      email: "alina@northloop.studio",
      role: "owner",
      memberType: "employee",
      teamGroupId: "tg_ops",
      weeklyCapacity: 40,
      billableRate: 145,
      costRate: 72,
      status: "active",
      color: "#4f46e5",
    },
    {
      id: "m_2",
      name: "Marcus Devane",
      email: "marcus@northloop.studio",
      role: "admin",
      memberType: "employee",
      teamGroupId: "tg_eng",
      weeklyCapacity: 40,
      billableRate: 135,
      costRate: 68,
      status: "active",
      color: "#0f766e",
    },
    {
      id: "m_3",
      name: "Priya Raman",
      email: "priya@northloop.studio",
      role: "supervisor",
      memberType: "employee",
      teamGroupId: "tg_design",
      weeklyCapacity: 40,
      billableRate: 120,
      costRate: 60,
      status: "active",
      color: "#b45309",
    },
    {
      id: "m_4",
      name: "Tomas Vega",
      email: "tomas@northloop.studio",
      role: "member",
      memberType: "employee",
      teamGroupId: "tg_eng",
      weeklyCapacity: 40,
      billableRate: 110,
      costRate: 55,
      status: "active",
      color: "#1d4ed8",
    },
    {
      id: "m_5",
      name: "Hannah Cole",
      email: "hannah@northloop.studio",
      role: "member",
      memberType: "employee",
      teamGroupId: "tg_design",
      weeklyCapacity: 32,
      billableRate: 105,
      costRate: 52,
      status: "active",
      color: "#be123c",
    },
    {
      id: "m_6",
      name: "Yusuf Karim",
      email: "yusuf@contractor.io",
      role: "member",
      memberType: "contractor",
      teamGroupId: "tg_eng",
      weeklyCapacity: 24,
      billableRate: 125,
      costRate: 85,
      status: "active",
      color: "#7c3aed",
    },
    {
      id: "m_7",
      name: "Grace Okoro",
      email: "grace@northloop.studio",
      role: "member",
      memberType: "employee",
      teamGroupId: "tg_ops",
      weeklyCapacity: 40,
      billableRate: 95,
      costRate: 48,
      status: "active",
      color: "#047857",
    },
    {
      id: "m_8",
      name: "Ben Lindqvist",
      email: "ben@northloop.studio",
      role: "limited",
      memberType: "contractor",
      teamGroupId: "tg_design",
      weeklyCapacity: 20,
      billableRate: 90,
      costRate: 60,
      status: "active",
      color: "#0369a1",
    },
  ];
  const members: Member[] = memberSeed.map((m) => ({ ...m, workspaceId: wsId }));

  const clientDefs: Array<[string, string, string, string]> = [
    ["c_1", "Acme Industrial", "Acme Industrial Group", "ap@acme-industrial.com"],
    ["c_2", "Verdant Health", "Verdant Health Inc.", "billing@verdanthealth.com"],
    ["c_3", "Northwind Retail", "Northwind Retail Ltd.", "finance@northwind.co"],
    ["c_4", "Lumen Robotics", "Lumen Robotics", "accounts@lumenrobotics.ai"],
    ["c_5", "Harbor & Pike", "Harbor & Pike LLP", "invoices@harborpike.law"],
  ];
  const clients = clientDefs.map(([id, name, company, email], i) => ({
    id,
    workspaceId: wsId,
    name,
    company,
    email,
    address: `${100 + i * 37} Market Street, Suite ${200 + i}\nPortland, OR 97205`,
    taxNumber: `US-${45000 + i * 111}`,
    defaultDiscount: i === 2 ? 5 : 0,
    defaultTax: i === 4 ? 0 : 8.5,
    notes: "",
    favorite: i < 2,
    budgetType: (i === 0 ? "money" : "none") as "money" | "none",
    budgetLimit: i === 0 ? 60000 : null,
    archived: false,
  }));

  const projectDefs: Array<
    [string, string, string | null, Project["billingMethod"], number | null, Project["budgetType"], number | null, boolean]
  > = [
    ["p_1", "Website Redesign", "c_1", "project_rate", 140, "money", 42000, false],
    ["p_2", "Customer Portal", "c_1", "member_rate", null, "hours", 480, false],
    ["p_3", "Brand System", "c_2", "fixed_fee", null, "money", 28000, false],
    ["p_4", "Patient App v2", "c_2", "member_rate", null, "hours", 620, false],
    ["p_5", "Store Rollout", "c_3", "project_rate", 120, "money", 30000, false],
    ["p_6", "Loyalty Program", "c_3", "project_rate", 120, "none", null, false],
    ["p_7", "Robotics Console", "c_4", "member_rate", null, "money", 75000, false],
    ["p_8", "Firmware Docs", "c_4", "project_rate", 110, "hours", 160, false],
    ["p_9", "Case Management", "c_5", "member_rate", null, "none", null, false],
    ["p_10", "Internal Tooling", null, "non_billable", null, "hours", 200, false],
    ["p_11", "Studio Operations", null, "non_billable", null, "none", null, false],
    ["p_12", "Legacy Migration", "c_3", "project_rate", 115, "money", 18000, true],
  ];

  const palette = [
    "#4f46e5",
    "#0f766e",
    "#b45309",
    "#be123c",
    "#1d4ed8",
    "#7c3aed",
    "#047857",
    "#0369a1",
    "#a16207",
    "#4338ca",
    "#0891b2",
    "#9333ea",
  ];

  const projects: Project[] = projectDefs.map(
    ([id, name, clientId, billingMethod, rate, budgetType, budgetLimit, archived], i) => ({
      id,
      workspaceId: wsId,
      clientId,
      name,
      code: name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .toUpperCase(),
      color: palette[i % palette.length]!,
      billingMethod,
      projectRate: rate,
      fixedFee: billingMethod === "fixed_fee" ? 28000 : null,
      estimateHours: budgetType === "hours" ? budgetLimit : [320, 250, 180][i % 3]!,
      budgetType,
      budgetLimit,
      budgetReset: "never",
      budgetIncludesExpenses: i % 3 === 0,
      budgetVisibleToMembers: true,
      budgetPreventTracking: i === 7,
      budgetThresholds: [75, 90, 100],
      favorite: i < 3,
      archived,
      source: "internal",
      externalId: null,
      externalUrl: null,
      integrationConnectionId: null,
      createdAt: subDays(today, 120 - i * 5).toISOString(),
    }),
  );

  const projectMembers: ProjectMember[] = [];
  projects.forEach((p, pi) => {
    const pool = members.filter((_, mi) => (mi + pi) % 3 !== 0);
    pool.slice(0, 3 + (pi % 3)).forEach((m) => {
      projectMembers.push({
        id: `pm_${p.id}_${m.id}`,
        projectId: p.id,
        memberId: m.id,
        rate: p.billingMethod === "member_rate" ? m.billableRate : null,
      });
    });
  });

  const taskTitles = [
    "Homepage redesign",
    "Design system audit",
    "Component library",
    "API integration",
    "Checkout flow",
    "Accessibility pass",
    "Analytics events",
    "Performance budget",
    "Onboarding flow",
    "Search experience",
    "Data migration script",
    "Reporting endpoints",
    "Notification service",
    "Mobile layout",
    "QA regression sweep",
    "Content modelling",
    "Auth hardening",
    "Billing webhooks",
  ];
  const sections = ["Discovery", "Build", "Launch"];
  const tagPool = ["frontend", "backend", "design", "urgent", "research"];

  const tasks: Task[] = [];
  let taskIndex = 0;
  projects.forEach((p, pi) => {
    const count = 3 + (pi % 3);
    for (let i = 0; i < count; i++) {
      const title = taskTitles[(taskIndex + i * 3) % taskTitles.length]!;
      const done = rand() < 0.28;
      const inProgress = !done && rand() < 0.45;
      const assignees = projectMembers
        .filter((pm) => pm.projectId === p.id)
        .slice(0, 1 + Math.floor(rand() * 2))
        .map((pm) => pm.memberId);
      tasks.push({
        id: `t_${p.id}_${i}`,
        workspaceId: wsId,
        projectId: p.id,
        title,
        section: sections[i % sections.length]!,
        status: done ? "done" : inProgress ? "in_progress" : "todo",
        estimateHours: [4, 8, 12, 16, 24][Math.floor(rand() * 5)]!,
        billable: p.billingMethod !== "non_billable",
        customRate: null,
        tags: [tagPool[Math.floor(rand() * tagPool.length)]!],
        assigneeIds: assignees,
        createdAt: subDays(today, 60 - i).toISOString(),
        completedAt: done ? subDays(today, Math.floor(rand() * 20)).toISOString() : null,
        source: "internal",
        externalId: null,
        externalUrl: null,
        order: i,
      });
      taskIndex++;
    }
  });

  // ---- time entries: 4 weeks of realistic activity -------------------------
  const notes = [
    "Iterating on layout",
    "Pairing session",
    "Client feedback round",
    "Bug triage",
    "Spec review",
    "Implementation",
    "QA and polish",
    "Standup + planning",
  ];
  const timeEntries: TimeEntry[] = [];
  const activeMembers = members.filter((m) => m.status === "active");
  for (let dayOffset = 27; dayOffset >= 0; dayOffset--) {
    const date = subDays(today, dayOffset);
    const dow = date.getDay();
    if (dow === 0 || dow === 6) continue;
    activeMembers.forEach((m, mi) => {
      if (rand() < 0.08) return;
      const target = (m.weeklyCapacity / 5) * (0.7 + rand() * 0.5);
      let logged = 0;
      let cursor = 9 * 3600 + Math.floor(rand() * 1800);
      let guard = 0;
      while (logged < target * 3600 && guard++ < 5) {
        const candidates = tasks.filter((t) =>
          projectMembers.some((pm) => pm.projectId === t.projectId && pm.memberId === m.id),
        );
        if (!candidates.length) break;
        const task = candidates[Math.floor(rand() * candidates.length)]!;
        const project = projects.find((p) => p.id === task.projectId)!;
        if (project.archived && rand() < 0.8) continue;
        const seconds = Math.round((0.5 + rand() * 2.5) * 3600);
        const start = new Date(date);
        start.setHours(0, 0, 0, 0);
        const startAt = new Date(start.getTime() + cursor * 1000);
        const endAt = new Date(startAt.getTime() + seconds * 1000);
        cursor += seconds + 900;
        logged += seconds;
        timeEntries.push({
          id: `te_${dayOffset}_${mi}_${guard}`,
          workspaceId: wsId,
          memberId: m.id,
          projectId: project.id,
          taskId: task.id,
          date: iso(date),
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          seconds,
          note: notes[Math.floor(rand() * notes.length)]!,
          source: rand() < 0.7 ? "timer" : "manual",
          billable: project.billingMethod !== "non_billable" && rand() > 0.12,
          invoiced: false,
          invoiceId: null,
          locked: false,
          createdAt: endAt.toISOString(),
          updatedAt: endAt.toISOString(),
        });
      }
    });
  }

  // Two running timers.
  const activeTimers = [
    {
      id: "at_1",
      workspaceId: wsId,
      memberId: "m_4",
      projectId: "p_2",
      taskId: tasks.find((t) => t.projectId === "p_2")?.id ?? null,
      note: "Wiring up portal endpoints",
      startedAt: new Date(Date.now() - 52 * 60 * 1000).toISOString(),
    },
    {
      id: "at_2",
      workspaceId: wsId,
      memberId: "m_5",
      projectId: "p_3",
      taskId: tasks.find((t) => t.projectId === "p_3")?.id ?? null,
      note: "Typography scale",
      startedAt: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
    },
  ];

  // ---- timesheets ----------------------------------------------------------
  const thisWeek = startOfWeek(today, { weekStartsOn: 1 });
  const timesheets: Timesheet[] = [];
  [3, 2, 1].forEach((weeksBack) => {
    const ws = subDays(thisWeek, weeksBack * 7);
    members.forEach((m, i) => {
      const approved = weeksBack > 1 || i % 4 !== 0;
      timesheets.push({
        id: `ts_${m.id}_${iso(ws)}`,
        workspaceId: wsId,
        memberId: m.id,
        weekStart: iso(ws),
        status: approved ? "approved" : "submitted",
        submittedAt: addDays(ws, 5).toISOString(),
        reviewedAt: approved ? addDays(ws, 6).toISOString() : null,
        reviewerId: approved ? "m_1" : null,
        rejectionReason: null,
      });
    });
  });
  // Lock approved entries.
  const approvedWeeks = new Set(
    timesheets.filter((t) => t.status === "approved").map((t) => `${t.memberId}|${t.weekStart}`),
  );
  timeEntries.forEach((e) => {
    const ws = iso(startOfWeek(new Date(`${e.date}T12:00:00`), { weekStartsOn: 1 }));
    if (approvedWeeks.has(`${e.memberId}|${ws}`)) e.locked = true;
  });

  // ---- timecards -----------------------------------------------------------
  const timecards: Timecard[] = [];
  for (let d = 10; d >= 0; d--) {
    const date = subDays(today, d);
    if ([0, 6].includes(date.getDay())) continue;
    members.slice(0, 5).forEach((m, i) => {
      const base = new Date(date);
      base.setHours(8 + (i % 2), 45, 0, 0);
      const out = new Date(base.getTime() + (8 + rand()) * 3600 * 1000);
      timecards.push({
        id: `tc_${m.id}_${iso(date)}`,
        workspaceId: wsId,
        memberId: m.id,
        date: iso(date),
        clockIn: base.toISOString(),
        clockOut: d === 0 ? null : out.toISOString(),
        breaks: [
          {
            id: `br_${m.id}_${d}`,
            start: new Date(base.getTime() + 3.5 * 3600 * 1000).toISOString(),
            end: new Date(base.getTime() + 4.2 * 3600 * 1000).toISOString(),
          },
        ],
      });
    });
  }

  // ---- time off ------------------------------------------------------------
  const timeOffTypes = [
    { id: "tot_vac", workspaceId: wsId, name: "Vacation", kind: "vacation" as const, color: "#4f46e5", paid: true },
    { id: "tot_sick", workspaceId: wsId, name: "Sick leave", kind: "sick" as const, color: "#be123c", paid: true },
    { id: "tot_pers", workspaceId: wsId, name: "Personal", kind: "personal" as const, color: "#b45309", paid: false },
    { id: "tot_hol", workspaceId: wsId, name: "Public holiday", kind: "holiday" as const, color: "#047857", paid: true },
  ];
  const timeOffAllocations = members.map((m) => ({
    id: `toa_${m.id}`,
    workspaceId: wsId,
    memberId: m.id,
    typeId: "tot_vac",
    periodYear: today.getFullYear(),
    totalDays: m.memberType === "contractor" ? 10 : 25,
    accrual: "monthly" as const,
    carryOverDays: 5,
  }));
  const timeOffRequests: TimeOffRequest[] = [
    ["tor_1", "m_3", "tot_vac", 4, 8, "approved"],
    ["tor_2", "m_6", "tot_sick", -2, -2, "approved"],
    ["tor_3", "m_7", "tot_vac", 12, 19, "pending"],
    ["tor_4", "m_2", "tot_pers", 9, 9, "pending"],
    ["tor_5", "m_5", "tot_hol", 25, 25, "approved"],
    ["tor_6", "m_4", "tot_vac", -9, -6, "approved"],
  ].map(([id, memberId, typeId, s, e, status]) => ({
    id: id as string,
    workspaceId: wsId,
    memberId: memberId as string,
    typeId: typeId as string,
    startDate: iso(addDays(today, s as number)),
    endDate: iso(addDays(today, e as number)),
    portion: "full" as const,
    customHours: null,
    status: status as TimeOffRequest["status"],
    note: "",
    createdAt: nowIso(),
  }));

  // ---- planner -------------------------------------------------------------
  const plannerAssignments: PlannerAssignment[] = [];
  members.forEach((m, i) => {
    const p1 = projects[(i * 2) % projects.length]!;
    const p2 = projects[(i * 2 + 3) % projects.length]!;
    plannerAssignments.push({
      id: `pa_${m.id}_a`,
      workspaceId: wsId,
      memberId: m.id,
      kind: "project",
      projectId: p1.id,
      taskId: null,
      timeOffTypeId: null,
      startDate: iso(thisWeek),
      endDate: iso(addDays(thisWeek, 4)),
      hoursPerDay: i % 3 === 0 ? 6 : 4,
      note: "",
    });
    plannerAssignments.push({
      id: `pa_${m.id}_b`,
      workspaceId: wsId,
      memberId: m.id,
      kind: "project",
      projectId: p2.id,
      taskId: null,
      timeOffTypeId: null,
      startDate: iso(addDays(thisWeek, 2)),
      endDate: iso(addDays(thisWeek, 6)),
      hoursPerDay: 3,
      note: "",
    });
  });

  // ---- expenses ------------------------------------------------------------
  const expenseCategories = [
    { id: "ec_travel", workspaceId: wsId, name: "Travel", unitRate: null, unitLabel: null },
    { id: "ec_software", workspaceId: wsId, name: "Software", unitRate: null, unitLabel: null },
    { id: "ec_meals", workspaceId: wsId, name: "Meals", unitRate: null, unitLabel: null },
    { id: "ec_materials", workspaceId: wsId, name: "Materials", unitRate: null, unitLabel: null },
    { id: "ec_mileage", workspaceId: wsId, name: "Mileage", unitRate: 0.67, unitLabel: "miles" },
    { id: "ec_other", workspaceId: wsId, name: "Other", unitRate: null, unitLabel: null },
  ];
  const expenseDefs: Array<[string, string, number, string]> = [
    ["ec_travel", "p_1", 480, "Client workshop flights"],
    ["ec_software", "p_2", 240, "Design tooling seats"],
    ["ec_meals", "p_3", 96.4, "Kickoff lunch"],
    ["ec_materials", "p_5", 1320, "Store signage prototypes"],
    ["ec_mileage", "p_5", 20.1, "Site visit"],
    ["ec_software", "p_7", 890, "Simulation licence"],
    ["ec_travel", "p_7", 1245, "On-site integration week"],
    ["ec_other", "p_9", 310, "Court filing fees"],
    ["ec_meals", "p_4", 142, "Sprint review catering"],
    ["ec_materials", "p_4", 620, "Usability lab rental"],
    ["ec_software", "p_10", 180, "CI minutes"],
    ["ec_travel", "p_8", 415, "Documentation sprint travel"],
  ];
  const expenses: Expense[] = expenseDefs.map(([categoryId, projectId, amount, description], i) => ({
    id: `ex_${i + 1}`,
    workspaceId: wsId,
    date: iso(subDays(today, 3 + i * 2)),
    categoryId,
    projectId,
    memberId: members[i % members.length]!.id,
    description,
    amount,
    quantity: categoryId === "ec_mileage" ? 30 : null,
    unitRate: categoryId === "ec_mileage" ? 0.67 : null,
    billable: i % 3 !== 0,
    countAsCost: true,
    invoiced: false,
    invoiceId: null,
    receiptName: i % 2 === 0 ? `receipt-${1000 + i}.pdf` : null,
    createdAt: nowIso(),
  }));

  // ---- invoices ------------------------------------------------------------
  const invoiceDefs: Array<[string, string, string, Invoice["status"], number, number]> = [
    ["inv_1", "INV-1001", "c_1", "paid", 40, 12600],
    ["inv_2", "INV-1002", "c_2", "sent", 22, 9800],
    ["inv_3", "INV-1003", "c_3", "partially_paid", 30, 7400],
    ["inv_4", "INV-1004", "c_4", "sent", 55, 15200],
    ["inv_5", "INV-1005", "c_5", "draft", 5, 4300],
    ["inv_6", "INV-1006", "c_1", "void", 70, 5100],
  ];
  const invoices: Invoice[] = [];
  const invoiceItems: InvoiceItem[] = [];
  const invoicePayments: InvoicePayment[] = [];
  invoiceDefs.forEach(([id, number, clientId, status, daysAgo, amount]) => {
    invoices.push({
      id,
      workspaceId: wsId,
      number,
      clientId,
      projectIds: projects.filter((p) => p.clientId === clientId).map((p) => p.id),
      issueDate: iso(subDays(today, daysAgo)),
      dueDate: iso(subDays(today, daysAgo - 21)),
      periodStart: iso(subDays(today, daysAgo + 30)),
      periodEnd: iso(subDays(today, daysAgo)),
      currency: "USD",
      taxRate: 8.5,
      discountRate: 0,
      reference: `PO-${9000 + Number(id.slice(4))}`,
      notes: "Payment due within 21 days.",
      status,
      createdAt: subDays(today, daysAgo).toISOString(),
    });
    invoiceItems.push({
      id: `ii_${id}_1`,
      invoiceId: id,
      description: "Professional services — tracked time",
      quantity: Math.round((amount / 140) * 10) / 10,
      rate: 140,
      kind: "time",
    });
    invoiceItems.push({
      id: `ii_${id}_2`,
      invoiceId: id,
      description: "Reimbursable expenses",
      quantity: 1,
      rate: Math.round(amount * 0.06),
      kind: "expense",
    });
    if (status === "paid") {
      invoicePayments.push({
        id: `ip_${id}`,
        invoiceId: id,
        date: iso(subDays(today, daysAgo - 14)),
        amount: amount * 1.085,
        note: "Bank transfer",
      });
    }
    if (status === "partially_paid") {
      invoicePayments.push({
        id: `ip_${id}`,
        invoiceId: id,
        date: iso(subDays(today, daysAgo - 10)),
        amount: Math.round(amount * 0.5),
        note: "Part payment",
      });
    }
  });

  const reportFolders = [
    { id: "rf_1", workspaceId: wsId, name: "Weekly ops" },
    { id: "rf_2", workspaceId: wsId, name: "Finance" },
  ];

  const baseConfig = {
    columns: ["member", "client", "project", "task", "time", "billableTime", "billableAmount"],
    groupBy: ["project"],
    period: "this_week" as const,
    customStart: null,
    customEnd: null,
    filters: {
      memberIds: [],
      clientIds: [],
      projectIds: [],
      teamGroupIds: [],
      billable: "all" as const,
    },
    formatting: { negativeProfit: true, budgetOver90: true, overtime: true },
    settings: { timeFormat: "hm" as const, rounding: 0 as const },
    schedule: { frequency: "none" as const, email: "" },
  };

  const savedReports = [
    ["sr_1", "Weekly Team Time", "rf_1", ["member", "project", "date", "time", "billableTime"], ["member"], "this_week"],
    ["sr_2", "Project Profitability", "rf_2", ["project", "client", "time", "billableAmount", "cost", "profit"], ["client"], "this_month"],
    ["sr_3", "Client Billing", "rf_2", ["client", "project", "billableTime", "billableAmount", "uninvoicedAmount"], ["client"], "this_month"],
    ["sr_4", "Member Utilization", "rf_1", ["member", "teamGroup", "time", "billableTime"], ["teamGroup"], "this_week"],
    ["sr_5", "Budget Status", null, ["project", "budget", "budgetUsed", "time"], ["project"], "this_month"],
    ["sr_6", "Uninvoiced Time", "rf_2", ["client", "project", "billableTime", "uninvoicedAmount"], ["client"], "last_month"],
    ["sr_7", "Expenses by Client", "rf_2", ["client", "project", "expense"], ["client"], "this_month"],
  ].map(([id, name, folderId, columns, groupBy, period]) => ({
    id: id as string,
    workspaceId: wsId,
    name: name as string,
    folderId: folderId as string | null,
    config: {
      ...baseConfig,
      columns: columns as string[],
      groupBy: groupBy as string[],
      period: period as typeof baseConfig.period,
    },
    createdAt: nowIso(),
  }));

  return {
    version: 1,
    workspace: {
      id: wsId,
      name: "Northloop Studio",
      timezone: "America/Los_Angeles",
      currency: "USD",
      dateFormat: "MMM d, yyyy",
      weekStart: 1,
      address: "1120 SW Alder St, Portland, OR 97205",
      email: "billing@northloop.studio",
    },
    settings: {
      workspaceId: wsId,
      apps: {
        clients: true,
        invoices: true,
        expenses: true,
        timecards: true,
        timeoff: true,
        planner: true,
      },
      tracking: {
        allowWithoutTask: true,
        requireEstimate: false,
        preventAfterEstimate: false,
        maxDailyHours: 12,
        maxWeeklyHours: 60,
        autoStopHours: 10,
        normalDayMin: 7,
        normalDayMax: 9,
      },
      team: { approvalsEnabled: true, editWindowDays: null },
      billing: { defaultTax: 8.5, dueDays: 21, rounding: 0 },
      demo: { activeMemberId: "m_1" },
    },
    teamGroups,
    members,
    clients,
    projects,
    projectMembers,
    tasks,
    timeEntries,
    activeTimers,
    auditLogs: [],
    timesheets,
    timecards,
    timeOffTypes,
    timeOffAllocations,
    timeOffRequests,
    plannerAssignments,
    expenseCategories,
    expenses,
    invoices,
    invoiceItems,
    invoicePayments,
    reportFolders,
    savedReports,
    integrations: INTEGRATIONS.map((provider, i) => ({
      id: `ic_${i}`,
      workspaceId: wsId,
      provider,
      status: "not_connected" as const,
    })),
  };
}

/**
 * A brand-new, empty workspace — what a real customer must see on day one.
 * Only the signing-in person exists as a member; no fake colleagues, projects,
 * expenses or invoices. The demo dataset above stays available behind the
 * "Load sample data" button in Settings.
 */
export function buildEmptyDb(): Database {
  const wsId = "ws_1";
  const me: Member = {
    id: "m_1",
    workspaceId: wsId,
    name: "You",
    email: "",
    role: "owner",
    memberType: "employee",
    teamGroupId: null,
    weeklyCapacity: 40,
    billableRate: 0,
    costRate: 0,
    status: "active",
    color: "#4f46e5",
  };
  return {
    version: 2,
    workspace: {
      id: wsId,
      name: "My Workspace",
      timezone: "UTC",
      currency: "USD",
      dateFormat: "MMM d, yyyy",
      weekStart: 1,
      address: "",
      email: "",
    },
    settings: {
      workspaceId: wsId,
      apps: {
        clients: true,
        invoices: true,
        expenses: true,
        timecards: true,
        timeoff: true,
        planner: true,
      },
      tracking: {
        allowWithoutTask: true,
        requireEstimate: false,
        preventAfterEstimate: false,
        maxDailyHours: 12,
        maxWeeklyHours: 60,
        autoStopHours: 10,
        normalDayMin: 7,
        normalDayMax: 9,
      },
      team: { approvalsEnabled: true, editWindowDays: null },
      billing: { defaultTax: 0, dueDays: 14, rounding: 0 },
      demo: { activeMemberId: "m_1" },
    },
    teamGroups: [],
    members: [me],
    clients: [],
    projects: [],
    projectMembers: [],
    tasks: [],
    timeEntries: [],
    activeTimers: [],
    auditLogs: [],
    timesheets: [],
    timecards: [],
    timeOffTypes: [
      { id: "tot_vac", workspaceId: wsId, name: "Vacation", kind: "vacation", color: "#4f46e5", paid: true },
      { id: "tot_sick", workspaceId: wsId, name: "Sick leave", kind: "sick", color: "#be123c", paid: true },
      { id: "tot_pers", workspaceId: wsId, name: "Personal", kind: "personal", color: "#b45309", paid: false },
      { id: "tot_hol", workspaceId: wsId, name: "Public holiday", kind: "holiday", color: "#047857", paid: true },
    ],
    timeOffAllocations: [],
    timeOffRequests: [],
    plannerAssignments: [],
    expenseCategories: [
      { id: "ec_travel", workspaceId: wsId, name: "Travel", unitRate: null, unitLabel: null },
      { id: "ec_software", workspaceId: wsId, name: "Software", unitRate: null, unitLabel: null },
      { id: "ec_meals", workspaceId: wsId, name: "Meals", unitRate: null, unitLabel: null },
      { id: "ec_materials", workspaceId: wsId, name: "Materials", unitRate: null, unitLabel: null },
      { id: "ec_mileage", workspaceId: wsId, name: "Mileage", unitRate: 0.67, unitLabel: "miles" },
      { id: "ec_other", workspaceId: wsId, name: "Other", unitRate: null, unitLabel: null },
    ],
    expenses: [],
    invoices: [],
    invoiceItems: [],
    invoicePayments: [],
    reportFolders: [],
    savedReports: [],
    integrations: INTEGRATIONS.map((provider, i) => ({
      id: `ic_${i}`,
      workspaceId: wsId,
      provider,
      status: "not_connected" as const,
    })),
  };
}
