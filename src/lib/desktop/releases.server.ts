/** Finds desktop installers on private GitHub Releases through the linked GitHub connector. */

export type DesktopPlatform = "mac" | "windows";

export type DesktopReleaseConfig = {
  repo: string;
  lovableApiKey: string;
  connectionApiKey: string;
  origin: string;
};

export type DesktopReleaseAsset = {
  id: number;
  name: string;
  browser_download_url: string;
};

type DesktopRelease = { assets: DesktopReleaseAsset[] };

type UpdaterManifest = {
  version: string;
  platforms: Record<string, { signature: string; url: string }>;
  [key: string]: unknown;
};

const SUFFIX: Record<DesktopPlatform, string[]> = {
  mac: [".dmg"],
  windows: ["-setup.exe", ".msi"],
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/github";

function headers(config: DesktopReleaseConfig, accept = "application/vnd.github+json"): HeadersInit {
  return {
    Accept: accept,
    Authorization: `Bearer ${config.lovableApiKey}`,
    "X-Connection-Api-Key": config.connectionApiKey,
    "User-Agent": "flowtracker",
  };
}

function validRepo(repo: string): boolean {
  return /^[\w.-]+\/[\w.-]+$/.test(repo);
}

async function latestRelease(config: DesktopReleaseConfig): Promise<DesktopRelease | null> {
  if (!validRepo(config.repo)) return null;
  const res = await fetch(`${GATEWAY_URL}/repos/${config.repo}/releases/latest`, {
    headers: headers(config),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text();
    console.error(`GitHub release lookup failed [${res.status}]: ${body}`);
    throw new Error(`GitHub release lookup failed [${res.status}]: ${body}`);
  }
  return (await res.json()) as DesktopRelease;
}

export function installerAsset(
  release: DesktopRelease | null,
  platform: DesktopPlatform,
): DesktopReleaseAsset | null {
  for (const suffix of SUFFIX[platform]) {
    const asset = release?.assets.find((candidate) => candidate.name.endsWith(suffix));
    if (asset) return asset;
  }
  return null;
}

export function assetUrl(config: DesktopReleaseConfig, asset: DesktopReleaseAsset): string {
  return `${config.origin}/api/public/desktop/asset/${asset.id}`;
}

export function rewriteManifestUrls(
  manifest: UpdaterManifest,
  release: DesktopRelease,
  origin: string,
): UpdaterManifest {
  const platforms = Object.fromEntries(
    Object.entries(manifest.platforms).map(([platform, entry]) => {
      const asset = release.assets.find((candidate) => candidate.browser_download_url === entry.url);
      return [platform, asset ? { ...entry, url: `${origin}/api/public/desktop/asset/${asset.id}` } : entry];
    }),
  );
  return { ...manifest, platforms };
}

export async function installerUrl(
  platform: DesktopPlatform,
  config: DesktopReleaseConfig,
): Promise<string | null> {
  const asset = installerAsset(await latestRelease(config), platform);
  return asset ? assetUrl(config, asset) : null;
}

export async function updaterManifest(config: DesktopReleaseConfig): Promise<UpdaterManifest | null> {
  const release = await latestRelease(config);
  const asset = release?.assets.find((candidate) => candidate.name === "latest.json");
  if (!release || !asset) return null;
  const res = await fetch(`${GATEWAY_URL}/repos/${config.repo}/releases/assets/${asset.id}`, {
    headers: headers(config, "application/octet-stream"),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`GitHub updater manifest download failed [${res.status}]: ${body}`);
    throw new Error(`GitHub updater manifest download failed [${res.status}]: ${body}`);
  }
  const manifest = (await res.json()) as UpdaterManifest;
  return rewriteManifestUrls(manifest, release, config.origin);
}

export function hasReleaseAsset(release: DesktopRelease | null, id: number): boolean {
  return release?.assets.some((asset) => asset.id === id) ?? false;
}

export async function releaseAssetDownload(
  id: number,
  config: DesktopReleaseConfig,
): Promise<Response | null> {
  if (!validRepo(config.repo) || !Number.isSafeInteger(id) || id <= 0) return null;
  const release = await latestRelease(config);
  if (!hasReleaseAsset(release, id)) return null;
  const res = await fetch(`${GATEWAY_URL}/repos/${config.repo}/releases/assets/${id}`, {
    headers: headers(config, "application/octet-stream"),
    redirect: "manual",
  });
  if (res.status === 404) return null;
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("Location");
    if (!location) throw new Error("GitHub asset download returned no download address");
    const hostname = new URL(location).hostname;
    if (hostname !== "release-assets.githubusercontent.com") {
      throw new Error(`Unexpected GitHub asset download host: ${hostname}`);
    }
    return Response.redirect(location, 302);
  }
  if (!res.ok) {
    const body = await res.text();
    console.error(`GitHub asset download failed [${res.status}]: ${body}`);
    throw new Error(`GitHub asset download failed [${res.status}]: ${body}`);
  }
  return new Response(res.body, {
    status: 200,
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Disposition": res.headers.get("Content-Disposition") ?? "attachment",
      "Cache-Control": "private, no-store",
    },
  });
}
