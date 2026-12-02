import { describe, expect, it } from "vitest";
import { personName } from "./display-name";

describe("personName", () => {
  it("uses full name when present", () => {
    expect(personName({ full_name: "Aliyan S", email: "tech@x.com" })).toBe("Aliyan S");
  });
  it("falls back to email when full name is empty or whitespace", () => {
    expect(personName({ full_name: "  ", email: "tech@x.com" })).toBe("tech@x.com");
    expect(personName({ full_name: null, email: "tech@x.com" })).toBe("tech@x.com");
  });
  it("uses the fallback when neither exists", () => {
    expect(personName(null)).toBe("Member");
    expect(personName({}, "Teammate")).toBe("Teammate");
  });
});
