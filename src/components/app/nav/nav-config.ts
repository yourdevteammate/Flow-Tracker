import {
  BarChart3,
  Blocks,
  CalendarRange,
  Clock,
  CreditCard,
  FolderKanban,
  HandCoins,
  Home,
  ListChecks,
  Receipt,
  Settings,
  TrendingUp,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { Capability, OrganizationRole } from "@/lib/permissions";
import type { AppKey } from "@/lib/settings/api";

export interface NavRow {
  to: string;
  label: string;
  icon?: typeof Home;
  capability?: Capability;
  app?: AppKey;
  hash?: string;
  group?: string;
  roles?: OrganizationRole[];
}

export interface NavSection {
  key: string;
  label: string;
  icon: typeof Home;
  match: string[];
  anyOf?: Capability[];
  roles?: OrganizationRole[];
  rows: NavRow[];
  extra?: "recentProjects";
}

const MANAGERS: OrganizationRole[] = ["owner", "admin", "manager"];
const OWNERS: OrganizationRole[] = ["owner", "admin"];

/** One logical home for every client-portal destination. */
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
    key: "my-work",
    label: "My Work",
    icon: ListChecks,
    match: ["/my-tasks", "/time"],
    anyOf: ["time.view_own"],
    rows: [
      { to: "/my-tasks", label: "My Tasks", icon: ListChecks, capability: "time.view_own" },
      { to: "/time", label: "My Time", icon: Clock, capability: "time.view_own" },
      { to: "/team/progress", label: "My Progress", icon: TrendingUp, capability: "time.view_own" },
    ],
  },
  {
    key: "projects",
    label: "Projects",
    icon: FolderKanban,
    match: ["/projects", "/clients"],
    anyOf: ["projects.view"],
    rows: [
      { to: "/projects", label: "All Projects", icon: FolderKanban, capability: "projects.view" },
    ],
    extra: "recentProjects",
  },
  {
    key: "team",
    label: "Team",
    icon: UsersRound,
    match: ["/team/time", "/team", "/teams", "/planner"],
    anyOf: ["time.view_team", "members.view", "teams.view", "planner.view"],
    roles: MANAGERS,
    rows: [
      { to: "/team/time", label: "Team Time", icon: Clock, capability: "time.view_team" },
      {
        to: "/team/time",
        label: "Timesheet Approvals",
        icon: ListChecks,
        capability: "timesheets.approve",
        hash: "approvals",
      },
      { to: "/team", label: "People", icon: Users, capability: "members.view" },
      { to: "/team/progress", label: "People Progress", icon: TrendingUp, capability: "time.view_team" },
      { to: "/teams", label: "Teams", icon: UsersRound, capability: "teams.view" },
      {
        to: "/planner",
        label: "Planner",
        icon: CalendarRange,
        app: "planner",
        capability: "planner.view",
      },
    ],
  },
  {
    key: "reports",
    label: "Reports",
    icon: BarChart3,
    match: ["/reports"],
    anyOf: ["reports.view"],
    roles: MANAGERS,
    rows: [{ to: "/reports", label: "Reports", icon: BarChart3, capability: "reports.view" }],
  },
  {
    key: "finance",
    label: "Finance",
    icon: Wallet,
    match: ["/expenses", "/invoices", "/splitwise", "/revenue", "/finance"],
    anyOf: ["expenses.view", "invoices.view", "splitwise.view", "revenue.view"],
    rows: [
      {
        to: "/splitwise",
        label: "Splitwise",
        icon: HandCoins,
        capability: "splitwise.view",
      },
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
      {
        to: "/revenue",
        label: "Revenue",
        icon: TrendingUp,
        capability: "revenue.view",
      },
      {
        to: "/finance/costs",
        label: "Project costs",
        icon: BarChart3,
        capability: "revenue.view",
        roles: ["owner"],
      },
      {
        to: "/finance/statements",
        label: "Card statements",
        icon: CreditCard,
        capability: "revenue.view",
        roles: ["owner"],
      },
    ],
  },
  {
    key: "admin",
    label: "Admin",
    icon: Settings,
    match: ["/integrations", "/settings", "/billing"],
    anyOf: ["integrations.manage", "organization.settings.view", "billing.view"],
    roles: OWNERS,
    rows: [
      {
        to: "/integrations",
        label: "Integrations",
        icon: Blocks,
        capability: "integrations.manage",
      },
      {
        to: "/settings",
        label: "Settings",
        icon: Settings,
        capability: "organization.settings.view",
      },
      { to: "/billing", label: "Subscription", icon: Wallet, capability: "billing.view" },
    ],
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
    return { ...DEFAULT_NAV_PREFERENCE, ...(JSON.parse(raw) as Partial<NavPreference>) };
  } catch {
    return DEFAULT_NAV_PREFERENCE;
  }
}

export function writeNavPreference(pref: NavPreference) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NAV_PREF_KEY, JSON.stringify(pref));
  } catch {
    // Navigation still works when browser storage is unavailable.
  }
}

export function sectionForPath(sections: NavSection[], pathname: string): string | null {
  let best: { key: string; len: number } | null = null;
  for (const section of sections) {
    for (const match of section.match) {
      if (pathname === match || pathname.startsWith(`${match}/`)) {
        if (!best || match.length > best.len) best = { key: section.key, len: match.length };
      }
    }
  }
  return best?.key ?? null;
}

/** Only the exact page and tab is active; sibling Team pages must not highlight together. */
export function isNavRowActive(row: NavRow, pathname: string, hash: string): boolean {
  if (pathname !== row.to) return false;
  return row.hash ? hash === row.hash : hash === "";
}

/** Home means the dashboard: the rail's Home icon goes straight there. */
export const HOME_PATH = "/dashboard" as const;

/**
 * The path a rail icon click should open, or null when the icon only selects
 * its panel. Only Home navigates — every other section keeps opening its panel.
 */
export function railClickTarget(section: NavSection | undefined): typeof HOME_PATH | null {
  if (!section || section.key !== "home") return null;
  const [only] = section.rows;
  return only && !only.hash && only.to === HOME_PATH ? HOME_PATH : null;
}