import { personName } from "@/lib/people/display-name";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { OrganizationRole } from "@/lib/permissions";

export type TeamStatus = Database["public"]["Enums"]["team_status"];
export type TeamRole = Database["public"]["Enums"]["team_role"];
export type EmploymentType = Database["public"]["Enums"]["employment_type"];
export type MembershipStatus = Database["public"]["Enums"]["membership_status"];

export interface TeamLeadSummary {
  membershipId: string;
  name: string;
}

export interface TeamRow {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  status: TeamStatus;
  workspaceId: string;
  workspaceName: string;
  organizationId: string;
  createdAt: string;
  leads: TeamLeadSummary[];
  memberCount: number;
  projectCount: number;
}

export interface TeamFilters {
  organizationId: string;
  search?: string;
  workspaceId?: string | "all";
  status?: TeamStatus | "all";
  sort?: "name" | "members" | "projects";
}

interface RawTeam {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  status: TeamStatus;
  workspace_id: string;
  organization_id: string;
  created_at: string;
  workspaces: { name: string } | null;
}

/**
 * Team directory for the active organization. Every row here is already
 * filtered by RLS: cross-tenant teams and guest access are impossible.
 */
export async function fetchTeams(filters: TeamFilters): Promise<TeamRow[]> {
  let query = supabase
    .from("teams")
    .select(
      "id, name, description, color, icon, status, workspace_id, organization_id, created_at, workspaces!inner(name)",
    )
    .eq("organization_id", filters.organizationId)
    .is("deleted_at", null);

  if (filters.workspaceId && filters.workspaceId !== "all")
    query = query.eq("workspace_id", filters.workspaceId);
  if (filters.status && filters.status !== "all") query = query.eq("status", filters.status);

  const search = filters.search?.trim();
  if (search) {
    const safe = search.replace(/[%,()]/g, "");
    query = query.or(`name.ilike.%${safe}%,description.ilike.%${safe}%`);
  }

  const { data, error } = await query.order("name").limit(200);
  if (error) throw new Error(error.message);

  const teams = (data ?? []) as unknown as RawTeam[];
  if (!teams.length) return [];

  const ids = teams.map((t) => t.id);
  const [membersRes, projectsRes] = await Promise.all([
    supabase
      .from("team_members")
      .select(
        "team_id, team_role, organization_membership_id, organization_memberships!inner(status, profiles!inner(full_name, display_name, email))",
      )
      .in("team_id", ids)
      .eq("organization_memberships.status", "active"),
    // RLS hides private projects the viewer cannot see, so counts stay honest.
    supabase.from("projects").select("id, team_id").in("team_id", ids).is("deleted_at", null),
  ]);

  const memberCount = new Map<string, number>();
  const leads = new Map<string, TeamLeadSummary[]>();
  for (const row of membersRes.data ?? []) {
    memberCount.set(row.team_id, (memberCount.get(row.team_id) ?? 0) + 1);
    if (row.team_role === "lead") {
      const m = row.organization_memberships as unknown as {
        profiles: { full_name: string; display_name: string | null; email?: string | null };
      };
      const list = leads.get(row.team_id) ?? [];
      list.push({
        membershipId: row.organization_membership_id,
        name: personName(m.profiles, "Member"),
      });
      leads.set(row.team_id, list);
    }
  }

  const projectCount = new Map<string, number>();
  for (const p of projectsRes.data ?? []) {
    if (p.team_id) projectCount.set(p.team_id, (projectCount.get(p.team_id) ?? 0) + 1);
  }

  const rows: TeamRow[] = teams.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    color: t.color,
    icon: t.icon,
    status: t.status,
    workspaceId: t.workspace_id,
    workspaceName: t.workspaces?.name ?? "",
    organizationId: t.organization_id,
    createdAt: t.created_at,
    leads: leads.get(t.id) ?? [],
    memberCount: memberCount.get(t.id) ?? 0,
    projectCount: projectCount.get(t.id) ?? 0,
  }));

  if (filters.sort === "members") rows.sort((a, b) => b.memberCount - a.memberCount);
  else if (filters.sort === "projects") rows.sort((a, b) => b.projectCount - a.projectCount);

  return rows;
}

export async function fetchTeam(teamId: string): Promise<TeamRow | null> {
  const { data, error } = await supabase
    .from("teams")
    .select(
      "id, name, description, color, icon, status, workspace_id, organization_id, created_at, workspaces!inner(name)",
    )
    .eq("id", teamId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !data) return null;

  const t = data as unknown as RawTeam;
  const rows = await fetchTeams({
    organizationId: t.organization_id,
    workspaceId: t.workspace_id,
    status: "all",
  });
  return rows.find((r) => r.id === teamId) ?? null;
}

export interface TeamMemberRow {
  membershipId: string;
  teamRole: TeamRole;
  name: string;
  email: string | null;
  role: OrganizationRole;
  employmentType: EmploymentType;
  jobTitle: string | null;
  status: MembershipStatus;
  addedAt: string;
}

export async function fetchTeamMembers(teamId: string): Promise<TeamMemberRow[]> {
  const { data, error } = await supabase
    .from("team_members")
    .select(
      "organization_membership_id, team_role, created_at, organization_memberships!inner(role, employment_type, status, job_title, profiles!inner(full_name, display_name, email))",
    )
    .eq("team_id", teamId);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const m = row.organization_memberships as unknown as {
      role: OrganizationRole;
      employment_type: EmploymentType;
      status: MembershipStatus;
      job_title: string | null;
      profiles: { full_name: string; display_name: string | null; email: string | null };
    };
    return {
      membershipId: row.organization_membership_id,
      teamRole: row.team_role,
      name: personName(m.profiles, "Member"),
      email: m.profiles?.email ?? null,
      role: m.role,
      employmentType: m.employment_type,
      jobTitle: m.job_title,
      status: m.status,
      addedAt: row.created_at,
    } satisfies TeamMemberRow;
  });
}

export interface TeamProjectRow {
  id: string;
  name: string;
  status: Database["public"]["Enums"]["project_status"];
  visibility: Database["public"]["Enums"]["project_visibility"];
  startDate: string | null;
  dueDate: string | null;
  ownerName: string | null;
  memberCount: number;
}

/** Projects whose primary team is this one. Private projects stay hidden by RLS. */
export async function fetchTeamProjects(teamId: string): Promise<TeamProjectRow[]> {
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, status, visibility, start_date, due_date, project_owner_membership_id")
    .eq("team_id", teamId)
    .is("deleted_at", null)
    .order("name");
  if (error) throw new Error(error.message);

  const rows = data ?? [];
  if (!rows.length) return [];

  const ownerIds = [...new Set(rows.map((r) => r.project_owner_membership_id).filter(Boolean))];
  const owners = new Map<string, string>();
  if (ownerIds.length) {
    const { data: people } = await supabase
      .from("organization_memberships")
      .select("id, profiles!inner(full_name, display_name, email)")
      .in("id", ownerIds as string[]);
    for (const p of people ?? []) {
      const prof = p.profiles as unknown as { full_name: string; display_name: string | null; email?: string | null };
      owners.set(p.id, personName(prof, ""));
    }
  }

  const counts = new Map<string, number>();
  const { data: members } = await supabase
    .from("project_members")
    .select("project_id")
    .in(
      "project_id",
      rows.map((r) => r.id),
    );
  for (const m of members ?? []) counts.set(m.project_id, (counts.get(m.project_id) ?? 0) + 1);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    status: r.status,
    visibility: r.visibility,
    startDate: r.start_date,
    dueDate: r.due_date,
    ownerName: r.project_owner_membership_id
      ? (owners.get(r.project_owner_membership_id) ?? null)
      : null,
    memberCount: counts.get(r.id) ?? 0,
  }));
}

export interface TeamActivityRow {
  id: string;
  action: string;
  createdAt: string;
  actorName: string | null;
  target: string | null;
}

const TEAM_ACTIONS = [
  "team_created",
  "team_updated",
  "team_archived",
  "team_restored",
  "team_member_added",
  "team_member_removed",
  "team_lead_assigned",
  "team_lead_removed",
];

export async function fetchTeamActivity(teamId: string): Promise<TeamActivityRow[]> {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, action, created_at, actor_membership_id, new_values, old_values")
    .eq("entity_type", "team")
    .eq("entity_id", teamId)
    .in("action", TEAM_ACTIONS)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return [];

  const rows = data ?? [];
  const names = new Map<string, string>();
  const actorIds = [...new Set(rows.map((r) => r.actor_membership_id).filter(Boolean))];
  const targetIds = new Set<string>();
  const targetOf = (row: (typeof rows)[number]): string | null => {
    const v = (row.new_values ?? row.old_values) as Record<string, unknown> | null;
    const id = v?.["organization_membership_id"];
    return typeof id === "string" ? id : null;
  };
  for (const r of rows) {
    const t = targetOf(r);
    if (t) targetIds.add(t);
  }

  const lookup = [...new Set([...(actorIds as string[]), ...targetIds])];
  if (lookup.length) {
    const { data: people } = await supabase
      .from("organization_memberships")
      .select("id, profiles!inner(full_name, display_name, email)")
      .in("id", lookup);
    for (const p of people ?? []) {
      const prof = p.profiles as unknown as { full_name: string; display_name: string | null; email?: string | null };
      names.set(p.id, personName(prof, ""));
    }
  }

  return rows.map((r) => {
    const target = targetOf(r);
    return {
      id: r.id,
      action: r.action ?? "",
      createdAt: r.created_at,
      actorName: r.actor_membership_id ? (names.get(r.actor_membership_id) ?? null) : null,
      target: target ? (names.get(target) ?? null) : null,
    };
  });
}

/* --------------------------------------------------------------- mutations */

export async function createTeam(input: {
  workspaceId: string;
  name: string;
  description?: string;
  color?: string;
  leadIds?: string[];
  memberIds?: string[];
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_team", {
    p_workspace_id: input.workspaceId,
    p_name: input.name,
    p_description: input.description ?? "",
    p_color: input.color ?? "",
    p_icon: "",
    p_lead_ids: input.leadIds ?? [],
    p_member_ids: input.memberIds ?? [],
  });
  if (error) throw new Error(error.message);
  return ((data ?? {}) as Record<string, string>)["team_id"] ?? "";
}

export async function updateTeam(input: {
  teamId: string;
  name?: string;
  description?: string;
  color?: string;
}): Promise<void> {
  const { error } = await supabase.rpc("update_team", {
    p_team_id: input.teamId,
    p_name: input.name ?? "",
    p_description: input.description ?? "",
    p_color: input.color ?? "",
    p_icon: "",
  });
  if (error) throw new Error(error.message);
}

export async function setTeamStatus(teamId: string, status: TeamStatus): Promise<void> {
  const { error } = await supabase.rpc("set_team_status", {
    p_team_id: teamId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
}

export async function addTeamMembers(
  teamId: string,
  membershipIds: string[],
  teamRole: TeamRole = "member",
): Promise<{ added: number; skipped: string[] }> {
  const { data, error } = await supabase.rpc("add_team_members", {
    p_team_id: teamId,
    p_membership_ids: membershipIds,
    p_team_role: teamRole,
  });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as { added?: number; skipped?: string[] };
  return { added: d.added ?? 0, skipped: d.skipped ?? [] };
}

export async function removeTeamMember(teamId: string, membershipId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_team_member", {
    p_team_id: teamId,
    p_membership_id: membershipId,
  });
  if (error) throw new Error(error.message);
}

export async function changeTeamRole(
  teamId: string,
  membershipId: string,
  teamRole: TeamRole,
): Promise<void> {
  const { error } = await supabase.rpc("change_team_role", {
    p_team_id: teamId,
    p_membership_id: membershipId,
    p_team_role: teamRole,
  });
  if (error) throw new Error(error.message);
}

export async function setProjectTeam(projectId: string, teamId: string | null): Promise<void> {
  const { error } = await supabase.rpc("set_project_team", {
    p_project_id: projectId,
    ...(teamId ? { p_team_id: teamId } : {}),
  });
  if (error) throw new Error(error.message);
}

/** Teams the signed-in person belongs to, with their role inside each team. */
export async function fetchMyTeamRoles(
  membershipId: string,
): Promise<Record<string, TeamRole>> {
  const { data, error } = await supabase
    .from("team_members")
    .select("team_id, team_role")
    .eq("organization_membership_id", membershipId);
  if (error) return {};
  const map: Record<string, TeamRole> = {};
  for (const row of data ?? []) map[row.team_id] = row.team_role;
  return map;
}

/** Organization members eligible to join a team (active + workspace access). */
export interface EligibleMember {
  membershipId: string;
  name: string;
  email: string | null;
  role: OrganizationRole;
  jobTitle: string | null;
}

export async function fetchEligibleMembers(
  organizationId: string,
  workspaceId: string,
): Promise<EligibleMember[]> {
  const { data: wsRows } = await supabase
    .from("workspace_memberships")
    .select("organization_membership_id")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  const ids = (wsRows ?? []).map((r) => r.organization_membership_id);

  const { data, error } = await supabase
    .from("organization_memberships")
    .select("id, role, job_title, profiles!inner(full_name, display_name, email)")
    .eq("organization_id", organizationId)
    .eq("status", "active")
    .limit(500);
  if (error) return [];

  return (data ?? [])
    .filter((m) => ids.includes(m.id) || m.role === "owner" || m.role === "admin")
    .map((m) => {
      const p = m.profiles as unknown as {
        full_name: string;
        display_name: string | null;
        email: string | null;
      };
      return {
        membershipId: m.id,
        name: personName(p, "Member"),
        email: p?.email ?? null,
        role: m.role as OrganizationRole,
        jobTitle: m.job_title,
      };
    });
}
