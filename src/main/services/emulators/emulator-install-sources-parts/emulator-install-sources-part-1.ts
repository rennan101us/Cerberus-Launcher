import type { EmulatorBinary, EmulatorInstallChannel, EmulatorInstallKind, EmulatorInstallLinkKind } from "@types";
import { type InstallArch, type InstallOs } from "../dolphin-install-source";

export type ReleaseChannel = "rolling" | "latest" | "release" | "prerelease";

export interface GithubAssetSource {
  type: "github";
  id: string;
  binary: EmulatorBinary;
  repo: string;
  channel: ReleaseChannel;
  channelLabel: EmulatorInstallChannel | null;
  assetPattern: RegExp;
  kind: Exclude<EmulatorInstallKind, "link">;
}

export interface LinkSource {
  type: "link";
  id: string;
  binary: EmulatorBinary;
  linkKind: EmulatorInstallLinkKind;
  url: string;
}

export type EmulatorSourceEntry = GithubAssetSource | LinkSource;

export const duckstationEntries = (
  os: InstallOs,
  arch: InstallArch
): EmulatorSourceEntry[] => {
  if (os === "win32") {
    const assetPattern =
      arch === "arm64"
        ? /^duckstation-windows-arm64-installer\.exe$/i
        : /^duckstation-windows-x64-installer\.exe$/i;
    return [
      {
        type: "github",
        id: "duckstation-install",
        binary: "duckstation",
        repo: "stenzek/duckstation",
        channel: "rolling",
        channelLabel: null,
        assetPattern,
        kind: "windows-installer",
      },
    ];
  }

  const assetPattern =
    arch === "arm64"
      ? /^DuckStation-arm64\.AppImage$/i
      : /^DuckStation-x64\.AppImage$/i;
  return [
    {
      type: "github",
      id: "duckstation-install",
      binary: "duckstation",
      repo: "stenzek/duckstation",
      channel: "rolling",
      channelLabel: null,
      assetPattern,
      kind: "linux-appimage",
    },
    {
      type: "link",
      id: "duckstation-aur",
      binary: "duckstation",
      linkKind: "aur",
      url: "https://aur.archlinux.org/packages/duckstation-git",
    },
  ];
};

export const pcsx2AssetPattern = (os: InstallOs, arch: InstallArch): RegExp => {
  if (os !== "win32") return /linux-appimage-x64-Qt\.AppImage$/i;
  if (arch === "arm64") return /windows-arm64-installer\.exe$/i;
  return /windows-x64-installer\.exe$/i;
};

export const pcsx2Entries = (
  os: InstallOs,
  arch: InstallArch
): EmulatorSourceEntry[] => {
  const isWindows = os === "win32";
  const hasNativeBuild = isWindows || arch === "x64";

  const entries: EmulatorSourceEntry[] = [];

  if (hasNativeBuild) {
    const assetPattern = pcsx2AssetPattern(os, arch);
    const kind: Exclude<EmulatorInstallKind, "link"> = isWindows
      ? "windows-installer"
      : "linux-appimage";

    entries.push(
      {
        type: "github",
        id: "pcsx2-release",
        binary: "pcsx2",
        repo: "PCSX2/pcsx2",
        channel: "release",
        channelLabel: "release",
        assetPattern,
        kind,
      },
      {
        type: "github",
        id: "pcsx2-prerelease",
        binary: "pcsx2",
        repo: "PCSX2/pcsx2",
        channel: "prerelease",
        channelLabel: "prerelease",
        assetPattern,
        kind,
      }
    );
  }

  if (!isWindows) {
    entries.push(
      {
        type: "link",
        id: "pcsx2-aur",
        binary: "pcsx2",
        linkKind: "aur",
        url: "https://aur.archlinux.org/packages/pcsx2",
      },
      {
        type: "link",
        id: "pcsx2-flatpak",
        binary: "pcsx2",
        linkKind: "flatpak",
        url: "https://flathub.org/en/apps/net.pcsx2.PCSX2",
      }
    );
  }

  return entries;
};

export const rpcs3Entries = (
  os: InstallOs,
  arch: InstallArch
): EmulatorSourceEntry[] => {
  if (os === "win32") {
    return [
      {
        type: "github",
        id: "rpcs3-install",
        binary: "rpcs3",
        repo: "RPCS3/rpcs3-binaries-win",
        channel: "latest",
        channelLabel: null,
        assetPattern: /_win64\.7z$/i,
        kind: "windows-archive",
      },
    ];
  }

  const entries: EmulatorSourceEntry[] = [];

  if (arch === "x64") {
    entries.push({
      type: "github",
      id: "rpcs3-install",
      binary: "rpcs3",
      repo: "RPCS3/rpcs3-binaries-linux",
      channel: "latest",
      channelLabel: null,
      assetPattern: /_linux64\.AppImage$/i,
      kind: "linux-appimage",
    });
  }

  entries.push(
    {
      type: "link",
      id: "rpcs3-aur",
      binary: "rpcs3",
      linkKind: "aur",
      url: "https://aur.archlinux.org/packages/rpcs3-git",
    },
    {
      type: "link",
      id: "rpcs3-flatpak",
      binary: "rpcs3",
      linkKind: "flatpak",
      url: "https://flathub.org/en/apps/net.rpcs3.RPCS3",
    }
  );

  return entries;
};
