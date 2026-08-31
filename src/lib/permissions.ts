import type { Database, ID, Member, Role, TimeEntry } from "./data/types";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  supervisor: "Supervisor",
  member: "Member",
  limited: "Limited member",
};

export interface Permissions {
  role: Role;
  isAdmin: boolean;
  canSeeFinancials: boolean;
  canManageProjects: boolean;
  canManageMembers: boolean;
  canApprove: boolean;
  canSeeTeam: boolean;
  canSeeInvoices: boolean;
  canOverrideLocks: boolean;
  canSeeOthersTime: boolean;
}

export function permissionsFor(member: Member | undefined): Permissions {
  const role = member?.role ?? "member";
  const isAdmin = role === "owner" || role === "admin";
  return {
    role,
    isAdmin,
    canSeeFinancials: isAdmin,
    canManageProjects: isAdmin,
    canManageMembers: isAdmin,
    canApprove: isAdmin || role === "supervisor",
    canSeeTeam: isAdmin || role === "supervisor" || role === "member",
    canSeeInvoices: isAdmin,
    canOverrideLocks: isAdmin,
    canSeeOthersTime: isAdmin || role === "supervisor",
  };
}

export function lockReason(entry: TimeEntry, perms: Permissions): string | null {
  if (perms.canOverrideLocks) return null;
  if (entry.invoiced) return "Invoiced — locked from editing";
  if (entry.locked) return "Approved timesheet — locked from editing";
  return null;
}

export function visibleMembers(db: Database, actorId: ID): Member[] {
  const actor = db.members.find((m) => m.id === actorId);
  const perms = permissionsFor(actor);
  if (perms.isAdmin) return db.members;
  if (perms.role === "limited") return db.members.filter((m) => m.id === actorId);
  const sharedProjects = db.projectMembers
    .filter((pm) => pm.memberId === actorId)
    .map((pm) => pm.projectId);
  const ids = new Set(
    db.projectMembers.filter((pm) => sharedProjects.includes(pm.projectId)).map((pm) => pm.memberId),
  );
  ids.add(actorId);
  return db.members.filter((m) => ids.has(m.id));
}
