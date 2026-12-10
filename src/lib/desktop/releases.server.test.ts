import { describe, expect, it } from "vitest";
import { hasReleaseAsset, installerAsset, rewriteManifestUrls } from "./releases.server";

const release = {
  assets: [
    { id: 11, name: "Flow.Tracker_0.1.0_universal.dmg", browser_download_url: "https://github.test/mac.dmg" },
    { id: 12, name: "Flow.Tracker_0.1.0_x64-setup.exe", browser_download_url: "https://github.test/windows.exe" },
  ],
};

describe("desktop GitHub releases", () => {
  it("chooses the platform installer from the latest release", () => {
    expect(installerAsset(release, "mac")?.id).toBe(11);
    expect(installerAsset(release, "windows")?.id).toBe(12);
    expect(installerAsset({ assets: [] }, "mac")).toBeNull();
  });

  it("allows downloads only for files attached to the latest desktop release", () => {
    expect(hasReleaseAsset(release, 11)).toBe(true);
    expect(hasReleaseAsset(release, 999)).toBe(false);
    expect(hasReleaseAsset(null, 11)).toBe(false);
  });

  it("routes every updater download through the private-release asset endpoint", () => {
    const manifest = rewriteManifestUrls(
      {
        version: "0.1.0",
        notes: "Desktop update",
        platforms: {
          "darwin-universal": { signature: "mac-signature", url: "https://github.test/mac.dmg" },
          "windows-x86_64-nsis": { signature: "windows-signature", url: "https://github.test/windows.exe" },
        },
      },
      release,
      "https://flowtracker.live",
    );

    expect(manifest.platforms["darwin-universal"]).toEqual({
      signature: "mac-signature",
      url: "https://flowtracker.live/api/public/desktop/asset/11",
    });
    expect(manifest.platforms["windows-x86_64-nsis"]).toEqual({
      signature: "windows-signature",
      url: "https://flowtracker.live/api/public/desktop/asset/12",
    });
    expect(manifest.notes).toBe("Desktop update");
  });
});
