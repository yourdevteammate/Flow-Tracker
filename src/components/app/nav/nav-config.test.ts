import { describe, expect, it } from "vitest";
import { HOME_PATH, NAV_SECTIONS, railClickTarget, sectionForPath } from "./nav-config";

const home = NAV_SECTIONS.find((s) => s.key === "home");
const homeSection = () => {
  if (!home) throw new Error("home nav section is missing");
  return home;
};

describe("rail Home click", () => {
  it("sends Home straight to the dashboard", () => {
    expect(HOME_PATH).toBe("/dashboard");
    expect(railClickTarget(homeSection())).toBe("/dashboard");
  });

  it("leaves every other icon opening its panel instead of navigating", () => {
    for (const section of NAV_SECTIONS.filter((s) => s.key !== "home")) {
      expect(railClickTarget(section)).toBeNull();
    }
  });

  it("stops navigating when Home's row no longer points at the dashboard", () => {
    expect(
      railClickTarget({ ...homeSection(), rows: [{ to: "/somewhere", label: "Dashboard" }] }),
    ).toBeNull();
  });

  it("treats the dashboard page as the Home section", () => {
    expect(sectionForPath(NAV_SECTIONS, "/dashboard")).toBe("home");
  });
});
