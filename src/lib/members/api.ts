import { personName } from "@/lib/people/display-name";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { OrganizationRole } from "@/lib/permissions";

export type EmploymentType = Database["public"]["Enums"]["employment_type"];
export type MembershipStatus = Database["public"]["Enums"]["membership_status"];
export type InvitationStatus = Database["public"]["Enums"]["invitation_status"];

export interface MemberRow {
  id: string;
  userId: string;
  role: OrganizationRole;
  employmentType: EmploymentType;
  status: MembershipStatus;
  jobTitle: string | null;
  joinedAt: string | null;
  fullName: string;
  email: string | null;
  teams: { id: string; name: string }[];
  workspaces: { id: string; name: string }[];
}

export interface MemberFilters {
  organizationId: string;
  search?: string;
  role?: OrganizationRole | "all";
  employmentType?: EmploymentType | "all";
  status?: MembershipStatus | "all";
  /** A team id, "all", or "unassigned" for members not in any team. */
  teamId?: string | "all" | "unassigned";
  workspaceId?: string | "all";
  page?: number;
  pageSize?: number;
}

export interface MemberPage {
  rows: MemberRow[];
  total: number;
}

/** Paged, filtered member list. Only membership/profile data is loaded. */
export async function fetchMembers(filters: MemberFilters): Promise<MemberPage> {
  const pageSize = filters.pageSize ?? 25;
  const page = filters.page ?? 0;

  // Team / workspace filters resolve to a membership id set first so the main
  // query stays a single indexed read.
  let restrictTo: string[] | null = null;

  let excludeIds: string[] = [];

  if (filters.teamId === "unassigned") {
    // Members with no team link at all inside this organization.
    const { data } = await supabase
      .from("team_members")
      .select("organization_membership_id, teams!inner(organization_id)")
      .eq("teams.organization_id", filters.organizationId);
    excludeIds = [...new Set((data ?? []).map((r) => r.organization_membership_id))];
  } else if (filters.teamId && filters.teamId !== "all") {
    const { data } = await supabase
      .from("team_members")
      .select("organization_membership_id")
      .eq("team_id", filters.teamId);
    restrictTo = (data ?? []).map((r) => r.organization_membership_id);
  }

  if (filters.workspaceId && filters.workspaceId !== "all") {
    const { data } = await supabase
      .from("workspace_memberships")
      .select("organization_membership_id")
      .eq("workspace_id", filters.workspaceId)
      .eq("status", "active");
    const ids = (data ?? []).map((r) => r.organization_membership_id);
    restrictTo = restrictTo ? restrictTo.filter((id) => ids.includes(id)) : ids;
  }

  if (restrictTo && restrictTo.length === 0) return { rows: [], total: 0 };

  let query = supabase
    .from("organization_memberships")
    .select(
      "id, user_id, role, employment_type, status, job_title, joined_at, profiles!inner(full_name, display_name, email)",
      { count: "exact" },
    )
    .eq("organization_id", filters.organizationId);

  if (restrictTo) query = query.in("id", restrictTo);
  if (excludeIds.length) query = query.not("id", "in", `(${excludeIds.join(",")})`);
  if (filters.role && filters.role !== "all") query = query.eq("role", filters.role);
  if (filters.employmentType && filters.employmentType !== "all")
    query = query.eq("employment_type", filters.employmentType);
  if (filters.status && filters.status !== "all") query = query.eq("status", filters.status);

  const search = filters.search?.trim();
  if (search) {
    const safe = search.replace(/[%,()]/g, "");
    query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%`, {
      referencedTable: "profiles",
    });
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: true })
    .range(page * pageSize, page * pageSize + pageSize - 1);

  if (error) throw new Error(error.message);

  const rows = (data ?? []).map((m) => {
    const p = m.profiles as unknown as {
      full_name: string;
      display_name: string | null;
      email: string | null;
    };
    return {
      id: m.id,
      userId: m.user_id,
      role: m.role as OrganizationRole,
      employmentType: m.employment_type,
      status: m.status,
      jobTitle: m.job_title,
      joinedAt: m.joined_at,
      fullName: personName(p, "Member"),
      email: p?.email ?? null,
      teams: [] as MemberRow["teams"],
      workspaces: [] as MemberRow["workspaces"],
    } satisfies MemberRow;
  });

  if (rows.length) {
    const ids = rows.map((r) => r.id);
    const [teams, workspaces] = await Promise.all([
      supabase
        .from("team_members")
        .select("organization_membership_id, teams!inner(id, name)")
        .in("organization_membership_id", ids),
      supabase
        .from("workspace_memberships")
        .select("organization_membership_id, status, workspaces!inner(id, name)")
        .in("organization_membership_id", ids)
        .eq("status", "active"),
    ]);
    for (const t of teams.data ?? []) {
      const team = t.teams as unknown as { id: string; name: string };
      rows.find((r) => r.id === t.organization_membership_id)?.teams.push(team);
    }
    for (const w of workspaces.data ?? []) {
      const ws = w.workspaces as unknown as { id: string; name: string };
      rows.find((r) => r.id === w.organization_membership_id)?.workspaces.push(ws);
    }
  }

  return { rows, total: count ?? rows.length };
}

export interface InvitationRow {
  id: string;
  email: string;
  role: OrganizationRole;
  employmentType: EmploymentType;
  jobTitle: string | null;
  status: InvitationStatus;
  createdAt: string;
  expiresAt: string | null;
  invitedBy: string | null;
  workspaces: string[];
}

/** Pending/handled invitations for the organization (owner/admin only via RLS). */
export async function fetchInvitations(organizationId: string): Promise<InvitationRow[]> {
  const { data, error } = await supabase
    .from("organization_invitations")
    .select(
      "id, email, role, employment_type, job_title, status, created_at, expires_at, invited_by_membership_id",
    )
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);

  const rows = data ?? [];
  const inviterIds = [...new Set(rows.map((r) => r.invited_by_membership_id).filter(Boolean))];
  const names = new Map<string, string>();
  if (inviterIds.length) {
    const { data: inviters } = await supabase
      .from("organization_memberships")
      .select("id, profiles!inner(full_name, display_name, email)")
      .in("id", inviterIds as string[]);
    for (const i of inviters ?? []) {
      const p = i.profiles as unknown as { full_name: string; display_name: string | null; email?: string | null };
      names.set(i.id, personName(p, ""));
    }
  }

  const wsByInvite = new Map<string, string[]>();
  if (rows.length) {
    const { data: links } = await supabase
      .from("organization_invitation_workspaces")
      .select("invitation_id, workspaces!inner(name)")
      .in(
        "invitation_id",
        rows.map((r) => r.id),
      );
    for (const l of links ?? []) {
      const ws = l.workspaces as unknown as { name: string };
      const list = wsByInvite.get(l.invitation_id) ?? [];
      list.push(ws.name);
      wsByInvite.set(l.invitation_id, list);
    }
  }

  const now = Date.now();
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    role: r.role as OrganizationRole,
    employmentType: r.employment_type,
    jobTitle: r.job_title,
    status:
      r.status === "pending" && r.expires_at && new Date(r.expires_at).getTime() <= now
        ? "expired"
        : r.status,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    invitedBy: r.invited_by_membership_id ? (names.get(r.invited_by_membership_id) ?? null) : null,
    workspaces: wsByInvite.get(r.id) ?? [],
  }));
}

export interface CreateInvitationInput {
  organizationId: string;
  email: string;
  role: OrganizationRole;
  employmentType: EmploymentType;
  jobTitle?: string;
  workspaceIds: string[];
  teamIds: string[];
}

export interface IssuedInvitation {
  invitationId: string;
  token: string;
  email: string;
  expiresAt: string;
}

function asIssued(data: unknown): IssuedInvitation {
  const d = data as Record<string, string>;
  return {
    invitationId: d["invitation_id"] ?? "",
    token: d["token"] ?? "",
    email: d["email"] ?? "",
    expiresAt: d["expires_at"] ?? "",
  };
}

export async function createInvitation(input: CreateInvitationInput): Promise<IssuedInvitation> {
  const { data, error } = await supabase.rpc("create_organization_invitation", {
    p_organization_id: input.organizationId,
    p_email: input.email,
    p_role: input.role,
    p_employment_type: input.employmentType,
    p_job_title: input.jobTitle ?? "",
    p_workspace_ids: input.workspaceIds,
    p_team_ids: input.teamIds,
  });
  if (error) throw new Error(error.message);
  return asIssued(data);
}

export async function resendInvitation(invitationId: string): Promise<IssuedInvitation> {
  const { data, error } = await supabase.rpc("resend_organization_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) throw new Error(error.message);
  return asIssued(data);
}

export async function revokeInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc("revoke_organization_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) throw new Error(error.message);
}

export async function updateMemberDetails(input: {
  membershipId: string;
  employmentType?: EmploymentType;
  jobTitle?: string;
}): Promise<void> {
  const { error } = await supabase.rpc("update_member_details", {
    p_membership_id: input.membershipId,
    ...(input.employmentType ? { p_employment_type: input.employmentType } : {}),
    p_job_title: input.jobTitle ?? "",
  });
  if (error) throw new Error(error.message);
}

export async function setMemberStatus(
  membershipId: string,
  status: MembershipStatus,
): Promise<void> {
  const { error } = await supabase.rpc("set_member_status", {
    p_membership_id: membershipId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
}

export async function setMemberWorkspaces(
  membershipId: string,
  workspaceIds: string[],
): Promise<void> {
  const { error } = await supabase.rpc("set_member_workspace_access", {
    p_membership_id: membershipId,
    p_workspace_ids: workspaceIds,
  });
  if (error) throw new Error(error.message);
}

export async function setMemberTeams(membershipId: string, teamIds: string[]): Promise<void> {
  const { error } = await supabase.rpc("set_member_teams", {
    p_membership_id: membershipId,
    p_team_ids: teamIds,
  });
  if (error) throw new Error(error.message);
}

export interface OrgTeam {
  id: string;
  name: string;
  workspaceId: string;
}

export async function fetchTeams(organizationId: string): Promise<OrgTeam[]> {
  const { data, error } = await supabase
    .from("teams")
    .select("id, name, workspace_id")
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .order("name");
  if (error) return [];
  return (data ?? []).map((t) => ({ id: t.id, name: t.name, workspaceId: t.workspace_id }));
}

export async function activeMemberCount(organizationId: string): Promise<number> {
  const { data } = await supabase.rpc("active_member_count", {
    p_organization_id: organizationId,
  });
  return typeof data === "number" ? data : 0;
}

export interface InvitationPreview {
  status: "pending" | "invalid" | "expired" | "revoked" | "accepted" | "unavailable";
  organizationName?: string;
  organizationLogoUrl?: string | null;
  email?: string;
  role?: OrganizationRole;
  inviterName?: string | null;
  expiresAt?: string;
}

export async function fetchInvitationPreview(token: string): Promise<InvitationPreview> {
  const { data, error } = await supabase.rpc("get_invitation_preview", { p_token: token });
  if (error) return { status: "invalid" };
  const d = (data ?? {}) as Record<string, string | null>;
  return {
    status: (d["status"] as InvitationPreview["status"]) ?? "invalid",
    ...(d["organization_name"] ? { organizationName: d["organization_name"] } : {}),
    organizationLogoUrl: d["organization_logo_url"] ?? null,
    ...(d["email"] ? { email: d["email"] } : {}),
    ...(d["role"] ? { role: d["role"] as OrganizationRole } : {}),
    inviterName: d["inviter_name"] ?? null,
    ...(d["expires_at"] ? { expiresAt: d["expires_at"] } : {}),
  };
}

export interface AcceptResult {
  result: "accepted" | "already_accepted";
  organizationId: string;
  organizationMembershipId: string;
}

export async function acceptInvitation(token: string): Promise<AcceptResult> {
  const { data, error } = await supabase.rpc("accept_organization_invitation", {
    p_token: token,
  });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Record<string, string>;
  return {
    result: (d["result"] as AcceptResult["result"]) ?? "accepted",
    organizationId: d["organization_id"] ?? "",
    organizationMembershipId: d["organization_membership_id"] ?? "",
  };
}

/** A pending invitation addressed to the signed-in person's own email. */
export interface MyPendingInvitation {
  invitationId: string;
  organizationId: string;
  organizationName: string;
  role: OrganizationRole;
  employmentType: EmploymentType;
  jobTitle: string | null;
  expiresAt: string;
}

/**
 * Invitations waiting for the signed-in person, resolved server-side from their
 * verified email — so someone who lost their invitation link can still join.
 */
export async function fetchMyPendingInvitations(): Promise<MyPendingInvitation[]> {
  const { data, error } = await supabase.rpc("pending_invitations_for_me");
  if (error) throw new Error(error.message);
  const rows = Array.isArray(data) ? (data as Record<string, string | null>[]) : [];
  return rows.map((r) => ({
    invitationId: String(r["invitation_id"]),
    organizationId: String(r["organization_id"]),
    organizationName: String(r["organization_name"] ?? "your team"),
    role: r["role"] as OrganizationRole,
    employmentType: r["employment_type"] as EmploymentType,
    jobTitle: r["job_title"] ?? null,
    expiresAt: String(r["expires_at"]),
  }));
}

/** Accepts one of the signed-in person's own pending invitations, without a link. */
export async function acceptPendingInvitation(invitationId: string): Promise<AcceptResult> {
  const { data, error } = await supabase.rpc("accept_invitation_for_me", {
    p_invitation_id: invitationId,
  });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Record<string, string>;
  return {
    result: (d["result"] as AcceptResult["result"]) ?? "accepted",
    organizationId: d["organization_id"] ?? "",
    organizationMembershipId: d["organization_membership_id"] ?? "",
  };
}
