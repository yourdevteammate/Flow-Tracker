/**
 * PLATFORM POLICY — ONE-WAY SYNC, NO OUTBOUND DELETES
 * ===================================================
 *
 * Sync is PULL-ONLY: external tool -> Timeflow Pro.
 *
 * Timeflow Pro must NEVER delete, archive, remove or otherwise destructively
 * modify anything inside a connected external tool. The only outbound write
 * ever permitted is a narrow status/completion UPDATE on an already-synced
 * external task, and only when the connection's push toggle is on.
 *
 * This is not a per-organization setting. It is a permanent, non-negotiable
 * guarantee we make to the organization on the other end of the connection.
 * Any violation is a critical bug, not a configuration issue.
 */

/** Permanent constant written into every integration connection's config. */
export const OUTBOUND_DELETE_FORBIDDEN = true as const;

/** Merge the policy flag into any connection config we write. */
export function withPolicyFlags<T extends Record<string, unknown>>(
  config: T,
): T & { outbound_delete_forbidden: true } {
  return { ...config, outbound_delete_forbidden: OUTBOUND_DELETE_FORBIDDEN };
}

/** HTTP verbs that can destroy remote data. Never allowed outbound. */
const FORBIDDEN_HTTP_METHODS = new Set(["DELETE"]);

/** Provider method names that would imply destructive remote writes. */
const FORBIDDEN_PROVIDER_METHODS = [
  "delete",
  "remove",
  "destroy",
  "archive",
  "trash",
  "purge",
];

export class OutboundDeleteForbiddenError extends Error {
  constructor(detail: string) {
    super(
      `Outbound delete blocked by platform policy (outbound_delete_forbidden): ${detail}. ` +
        `Sync is pull-only; Timeflow Pro never destroys data in a connected tool.`,
    );
    this.name = "OutboundDeleteForbiddenError";
  }
}

/**
 * The single, narrow exception to the DELETE ban: unsubscribing our own event
 * subscription (webhook) from the provider. A webhook registration is OUR
 * plumbing — it is not the customer's project, task, or any other content — and
 * removing it destroys none of their data. Nothing else may ever be added here.
 */
const WEBHOOK_SUBSCRIPTION_PATH = /^\/webhooks\/[A-Za-z0-9_-]+(\?.*)?$/;

/**
 * Defense-in-depth guard on every outbound provider HTTP call. Blocks DELETE
 * verbs and any path that reads as a removal endpoint.
 */
export function assertOutboundCallAllowed(method: string, path: string): void {
  const verb = (method || "GET").toUpperCase();
  if (FORBIDDEN_HTTP_METHODS.has(verb) && !WEBHOOK_SUBSCRIPTION_PATH.test(path)) {
    throw new OutboundDeleteForbiddenError(`${verb} ${path}`);
  }
  const lowered = path.toLowerCase();
  if (/(^|[/_?&=])(delete|remove|trash|destroy)($|[/_?&=])/.test(lowered)) {
    throw new OutboundDeleteForbiddenError(`${verb} ${path}`);
  }
}

function isForbiddenProviderMethod(name: string): boolean {
  const lowered = name.toLowerCase();
  return FORBIDDEN_PROVIDER_METHODS.some((word) => lowered.includes(word));
}

/**
 * Wraps a provider adapter so a destructive method added by mistake in the
 * future is unreachable: calling it throws instead of touching the remote tool.
 */
export function guardProvider<T extends object>(provider: T): T {
  return new Proxy(provider, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && isForbiddenProviderMethod(prop)) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === "function") {
          return () => {
            console.error(
              `[integrations] Blocked destructive provider method "${prop}" — outbound deletes are forbidden.`,
            );
            throw new OutboundDeleteForbiddenError(`provider.${prop}()`);
          };
        }
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
