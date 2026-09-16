/**
 * The membership that represents the signed-in person.
 *
 * Organization members can read each other's membership rows, so matching on
 * organization alone would pick whichever row came back first (usually the
 * owner) and every personal page would show that person's data instead.
 */
export function selectActiveMembership<
  T extends { organization_id: string; user_id: string | null },
>(memberships: T[], activeOrganizationId: string | null, userId: string | null): T | null {
  if (!activeOrganizationId || !userId) return null;
  return (
    memberships.find((m) => m.organization_id === activeOrganizationId && m.user_id === userId) ??
    null
  );
}
