/** Same rule as the database trigger on projects.github_url. */
export interface GithubRepo {
  owner: string;
  repo: string;
  url: string;
}

const PATTERN = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/;

export function parseGithubRepoUrl(input: string | null | undefined): GithubRepo | null {
  const trimmed = (input ?? "").trim().replace(/\/+$/, "").replace(/\.git$/, "");
  const m = PATTERN.exec(trimmed);
  const owner = m?.[1];
  const repo = m?.[2];
  if (!owner || !repo || repo === "." || repo === "..") return null;
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

/** Empty is allowed (clears the link); otherwise it must parse. */
export function githubUrlError(input: string | null | undefined): string | null {
  if (!(input ?? "").trim()) return null;
  return parseGithubRepoUrl(input) ? null : "Use a link like https://github.com/owner/repo";
}
