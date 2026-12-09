/** Finds desktop installers on the GitHub Releases of DESKTOP_RELEASES_REPO ("owner/repo"). */

export type DesktopPlatform = "mac" | "windows";

const SUFFIX: Record<DesktopPlatform, string[]> = {
  mac: [".dmg"],
  windows: ["-setup.exe", ".msi"],
};

function repo(): string | null {
  const r = process.env["DESKTOP_RELEASES_REPO"]?.trim();
  return r && /^[\w.-]+\/[\w.-]+$/.test(r) ? r : null;
}

async function latestRelease(): Promise<{ assets: { name: string; browser_download_url: string }[] } | null> {
  const r = repo();
  if (!r) return null;
  const res = await fetch(`https://api.github.com/repos/${r}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "flowtracker" },
  });
  if (!res.ok) return null;
  return (await res.json()) as { assets: { name: string; browser_download_url: string }[] };
}

export async function installerUrl(platform: DesktopPlatform): Promise<string | null> {
  const rel = await latestRelease();
  for (const suffix of SUFFIX[platform]) {
    const a = rel?.assets.find((x) => x.name.endsWith(suffix));
    if (a) return a.browser_download_url;
  }
  return null;
}

export async function updaterManifest(): Promise<unknown | null> {
  const rel = await latestRelease();
  const a = rel?.assets.find((x) => x.name === "latest.json");
  if (!a) return null;
  const res = await fetch(a.browser_download_url, { headers: { "User-Agent": "flowtracker" } });
  return res.ok ? res.json() : null;
}
