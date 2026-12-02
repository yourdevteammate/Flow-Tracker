/**
 * Single source of truth for how a person is named in the UI:
 * profile full_name, falling back to email only when the name is empty.
 */
export type PersonNameSource =
  | { full_name?: string | null | undefined; email?: string | null | undefined }
  | null
  | undefined;

export function personName(p: PersonNameSource, fallback = "Member"): string {
  const name = p?.full_name?.trim();
  if (name) return name;
  const email = p?.email?.trim();
  if (email) return email;
  return fallback;
}
