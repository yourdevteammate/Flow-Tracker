import { describe, expect, it } from "bun:test";
import { selectActiveMembership } from "./organization-context";

const rows = [
  { organization_id: "org-1", user_id: "owner-user" },
  { organization_id: "org-1", user_id: "member-user" },
  { organization_id: "org-2", user_id: "member-user" },
];

describe("selectActiveMembership", () => {
  it("picks the signed-in user's membership, not the first row", () => {
    expect(selectActiveMembership(rows, "org-1", "member-user")).toEqual({
      organization_id: "org-1",
      user_id: "member-user",
    });
  });

  it("picks the owner's own membership when the owner is signed in", () => {
    expect(selectActiveMembership(rows, "org-1", "owner-user")).toEqual({
      organization_id: "org-1",
      user_id: "owner-user",
    });
  });

  it("returns null instead of falling back to someone else", () => {
    expect(selectActiveMembership(rows, "org-1", "outsider")).toBeNull();
    expect(selectActiveMembership(rows, "org-1", null)).toBeNull();
    expect(selectActiveMembership(rows, null, "member-user")).toBeNull();
  });

  it("scopes to the active organization", () => {
    expect(selectActiveMembership(rows, "org-2", "member-user")).toEqual({
      organization_id: "org-2",
      user_id: "member-user",
    });
  });
});
