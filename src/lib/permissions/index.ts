export * from "./types";
export * from "./matrix";
export * from "./checks";
export { usePermissions, type PermissionsValue } from "./use-permissions";

import type { Role, TimeEntry } from "@/lib/data/types";

/** Labels for the local prototype dataset roles (not organization roles). */
export const LOCAL_ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  supervisor: "Supervisor",
  member: "Member",
  limited: "Limited member",
};

export function lockReason(
  entry: TimeEntry,
  perms: { canOverrideLocks: boolean },
): string | null {
  if (perms.canOverrideLocks) return null;
  if (entry.invoiced) return "Invoiced — locked from editing";
  if (entry.locked) return "Approved timesheet — locked from editing";
  return null;
}
