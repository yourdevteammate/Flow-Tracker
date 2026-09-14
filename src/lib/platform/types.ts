/**
 * PLATFORM permissions — internal Timeflow staff only.
 *
 * Completely separate from organization (customer) permissions. Holding
 * Owner inside a customer organization never grants any of these.
 */
export type PlatformRole = "super_admin" | "support";

export const PLATFORM_CAPABILITIES = [
  "platform.organizations.view",
  "platform.organizations.suspend",
  "platform.subscriptions.view",
  "platform.customers.view",
  "platform.settings.manage",
] as const;

export type PlatformCapability = (typeof PLATFORM_CAPABILITIES)[number];

export const PLATFORM_ROLE_CAPABILITIES: Record<PlatformRole, readonly PlatformCapability[]> = {
  super_admin: [
    "platform.organizations.view",
    "platform.organizations.suspend",
    "platform.subscriptions.view",
    "platform.customers.view",
    "platform.settings.manage",
  ],
  support: ["platform.organizations.view", "platform.subscriptions.view", "platform.customers.view"],
};

export const PLATFORM_ROLE_LABEL: Record<PlatformRole, string> = {
  super_admin: "Super admin",
  support: "Support",
};

export function hasPlatformCapability(
  role: PlatformRole | null,
  capability: PlatformCapability,
): boolean {
  if (!role) return false;
  return PLATFORM_ROLE_CAPABILITIES[role].includes(capability);
}
