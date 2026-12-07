import { describe, expect, it } from "vitest";
import { HOME_PATH, isNavRowActive, NAV_SECTIONS, railClickTarget, sectionForPath } from "./nav-config";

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

describe("sidebar page selection", () => {
  const team = NAV_SECTIONS.find((section) => section.key === "team");
  const teamRow = (label: string) => {
    const row = team?.rows.find((candidate) => candidate.label === label);
    if (!row) throw new Error(`${label} nav row is missing`);
    return row;
  };

  it("selects Team Time only on the main team-time view", () => {
    const row = teamRow("Team Time");
    expect(isNavRowActive(row, "/team/time", "")).toBe(true);
    expect(isNavRowActive(row, "/team/time", "approvals")).toBe(false);
    expect(isNavRowActive(row, "/team", "")).toBe(false);
  });

  it("selects Timesheet Approvals only on its own tab", () => {
    const row = teamRow("Timesheet Approvals");
    expect(isNavRowActive(row, "/team/time", "approvals")).toBe(true);
    expect(isNavRowActive(row, "/team/time", "")).toBe(false);
  });

  it("does not select People on Team Time or other nested team pages", () => {
    const row = teamRow("People");
    expect(isNavRowActive(row, "/team", "")).toBe(true);
    expect(isNavRowActive(row, "/team/time", "")).toBe(false);
    expect(isNavRowActive(row, "/team/progress", "")).toBe(false);
  });
});
