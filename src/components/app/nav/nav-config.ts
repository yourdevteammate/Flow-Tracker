import {
  BarChart3,
  Blocks,
  Building2,
  CalendarRange,
  Clock,
  FolderKanban,
  Home,
  ListChecks,
  MoreHorizontal,
  Receipt,
  Settings,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { Capability, OrganizationRole } from "@/lib/permissions";
import type { AppKey } from "@/lib/data/types";

export interface NavRow {
  to: string;
  label: string;
  hint?: string;
  icon?: typeof Home;
  capability?: Capability;
  app?: AppKey;
  hash?: string;
  /** Roles that see this row. Omitted means every role. */
  roles?: OrganizationRole[];
}

export interface NavSection {
  key: string;
  label: string;
  icon: typeof Home;
  /** Route prefixes that make this rail section active. */
  match: string[];
  /** Section is hidden entirely unless the person holds one of these. */
  anyOf?: Capability[];
  /** Roles that see this section. Omitted means every role. */
  roles?: OrganizationRole[];
  rows: NavRow[];
  /** Extra panel content rendered under the rows. */
  extra?: "recentProjects" | "myTimer" | "projectList" | "connections" | "account";
}

// "admin" is the retired legacy value, treated everywhere as Owner.
const STAFF: OrganizationRole[] = ["owner", "admin", "manager"];
const ADMINS: OrganizationRole[] = ["owner", "admin"];
const OWNERS: OrganizationRole[] = ["owner", "admin"];

/**
 * Two-tier navigation map. Every entry points at a route that already exists —
 * this file only decides where links live and who is shown them. Page-level
 * permission checks are untouched.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    key: "home",
    label: "Home",
    icon: Home,
    match: ["/dashboard"],
    rows: [{ to: "/dashboard", label: "Dashboard", icon: Home }],
    extra: "recentProjects",
  },
  {
    key: "time",
    label: "My Work",
    icon: Clock,
    match: ["/time", "/my-tasks"],
    anyOf: ["time.view_own"],
    rows: [
      {
        to: "/my-tasks",
        label: "My Tasks",
        icon: ListChecks,
        capability: "time.view_own",
        roles: ["owner", "admin", "manager", "member"],
      },
      {
        to: "/time",
        label: "My Time",
        hint: "List & weekly timesheet",
        icon: Clock,
        capability: "time.view_own",
      },
    ],
    extra: "myTimer",
  },
  {
    key: "team",
    label: "Team",
    icon: UsersRound,
    match: ["/team/time", "/team"],
    anyOf: ["time.view_team"],
    roles: STAFF,
    rows: [
      { to: "/team/time", label: "Team Time", icon: Clock, capability: "time.view_team" },
      {
        to: "/team/time",
        label: "Timesheet Approvals",
        icon: ListChecks,
        capability: "timesheets.approve",
        hash: "approvals",
      },
      { to: "/reports", label: "Reports", icon: BarChart3, capability: "reports.view" },
    ],
  },
  {
    key: "work",
    label: "Work",
    icon: FolderKanban,
    match: ["/projects", "/teams", "/clients"],
    anyOf: ["projects.view", "teams.view", "clients.manage"],
    rows: [
      { to: "/projects", label: "All Projects", icon: FolderKanban, capability: "projects.view" },
      { to: "/teams", label: "Teams", icon: Users, capability: "teams.view", roles: STAFF },
      {
        to: "/clients",
        label: "Clients",
        icon: Building2,
        app: "clients",
        capability: "clients.manage",
        roles: STAFF,
      },
    ],
    extra: "projectList",
  },
  {
    key: "analyze",
    label: "Analyze",
    icon: BarChart3,
    match: ["/reports", "/expenses", "/invoices"],
    anyOf: ["reports.view", "expenses.view", "invoices.view"],
    roles: STAFF,
    rows: [
      { to: "/reports", label: "Reports", icon: BarChart3, capability: "reports.view" },
      {
        to: "/expenses",
        label: "Expenses",
        icon: Wallet,
        app: "expenses",
        capability: "expenses.view",
      },
      {
        to: "/invoices",
        label: "Invoices",
        icon: Receipt,
        app: "invoices",
        capability: "invoices.view",
      },
    ],
  },
  {
    key: "workspace",
    label: "Workspace",
    icon: Blocks,
    match: ["/integrations", "/apps"],
    anyOf: ["integrations.manage", "apps.manage"],
    roles: ADMINS,
    rows: [
      {
        to: "/integrations",
        label: "Manage Integrations",
        icon: Blocks,
        capability: "integrations.manage",
      },
      { to: "/apps", label: "Apps", icon: Blocks, capability: "apps.manage" },
    ],
    extra: "connections",
  },
  {
    key: "people",
    label: "People",
    icon: Users,
    match: ["/team"],
    anyOf: ["members.view"],
    roles: STAFF,
    rows: [
      { to: "/team", label: "People", icon: Users, capability: "members.view" },
      {
        to: "/team",
        label: "Invitations",
        icon: Users,
        capability: "members.manage",
        hash: "invitations",
      },
      { to: "/teams", label: "Teams", icon: UsersRound, capability: "teams.view" },
    ],
  },
  {
    key: "more",
    label: "More",
    icon: MoreHorizontal,
    match: ["/settings", "/planner"],
    rows: [
      {
        to: "/settings",
        label: "Organization settings",
        icon: Settings,
        capability: "organization.settings.view",
        roles: ADMINS,
      },
      {
        to: "/billing",
        label: "Billing",
        icon: Wallet,
        capability: "billing.view",
        roles: OWNERS,
      },
      {
        to: "/planner",
        label: "Planner",
        icon: CalendarRange,
        app: "planner",
        capability: "planner.view",
      },
    ],
    extra: "account",
  },
];

export const NAV_PREF_KEY = "chronoly.nav.v1";

export interface NavPreference {
  section: string;
  pinned: boolean;
  railCollapsed: boolean;
}

export const DEFAULT_NAV_PREFERENCE: NavPreference = {
  section: "home",
  pinned: true,
  railCollapsed: false,
};

export function readNavPreference(): NavPreference {
  if (typeof window === "undefined") return DEFAULT_NAV_PREFERENCE;
  try {
    const raw = window.localStorage.getItem(NAV_PREF_KEY);
    if (!raw) return DEFAULT_NAV_PREFERENCE;
    const parsed = JSON.parse(raw) as Partial<NavPreference>;
    return { ...DEFAULT_NAV_PREFERENCE, ...parsed };
  } catch {
    return DEFAULT_NAV_PREFERENCE;
  }
}

export function writeNavPreference(pref: NavPreference) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NAV_PREF_KEY, JSON.stringify(pref));
  } catch {
    /* storage unavailable — preference simply isn't remembered */
  }
}

/** Longest-prefix match so deep links highlight the right rail icon. */
export function sectionForPath(sections: NavSection[], pathname: string): string | null {
  let best: { key: string; len: number } | null = null;
  for (const s of sections) {
    for (const m of s.match) {
      if (pathname === m || pathname.startsWith(`${m}/`)) {
        if (!best || m.length > best.len) best = { key: s.key, len: m.length };
      }
    }
  }
  return best?.key ?? null;
}
