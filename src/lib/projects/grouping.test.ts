import { describe, expect, it } from "vitest";
import { parseGithubRepoUrl, githubUrlError } from "./github";
import { groupByType, projectTypeClientError, sortProjects } from "./grouping";

const p = (name: string, _unused: null, dueDate: string | null = null) => ({
  name,
  status: "active" as const,
  dueDate,
});

describe("sortProjects", () => {
  it("puts projects without a due date last", () => {
    const out = sortProjects([p("A", null), p("B", null, "2026-12-10"), p("C", null, "2026-12-01")], "due");
    expect(out.map((x) => x.name)).toEqual(["C", "B", "A"]);
  });
});

describe("project type rule", () => {
  it("requires a client for client projects", () => {
    expect(projectTypeClientError("client", null)).not.toBeNull();
    expect(projectTypeClientError("client", "c1")).toBeNull();
  });
  it("forbids a client on internal projects", () => {
    expect(projectTypeClientError("internal", "c1")).not.toBeNull();
    expect(projectTypeClientError("internal", null)).toBeNull();
  });
  it("allows radar projects with or without a client", () => {
    expect(projectTypeClientError("radar", null)).toBeNull();
    expect(projectTypeClientError("radar", "c1")).toBeNull();
  });
  it("groups projects into client, internal and radar", () => {
    const g = groupByType([
      { projectType: "client" as const },
      { projectType: "internal" as const },
      { projectType: "radar" as const },
    ]);
    expect(g.client).toHaveLength(1);
    expect(g.internal).toHaveLength(1);
    expect(g.radar).toHaveLength(1);
  });
});

describe("GitHub link", () => {
  it("parses owner and repo and normalizes the URL", () => {
    expect(parseGithubRepoUrl("https://github.com/acme/web-app.git/")).toEqual({
      owner: "acme",
      repo: "web-app",
      url: "https://github.com/acme/web-app",
    });
  });
  it("rejects non-https, other hosts and deeper paths", () => {
    expect(parseGithubRepoUrl("http://github.com/acme/web")).toBeNull();
    expect(parseGithubRepoUrl("https://gitlab.com/acme/web")).toBeNull();
    expect(parseGithubRepoUrl("https://github.com/acme/web/tree/main")).toBeNull();
    expect(parseGithubRepoUrl("https://github.com/acme")).toBeNull();
  });
  it("allows an empty value to clear the link", () => {
    expect(githubUrlError("")).toBeNull();
    expect(githubUrlError("nope")).not.toBeNull();
  });
});
