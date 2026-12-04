import axios from "axios";
import type { EmulatorBinary, ResolvedInstallOption } from "@types";
import { logger } from "../../logger";
import { buildDolphinInstallOption, DOLPHIN_DOWNLOADS_PAGE, pickLatestDolphinReleaseTag, type InstallArch, type InstallOs } from "../dolphin-install-source";
import { duckstationEntries, pcsx2Entries, rpcs3Entries } from "./emulator-install-sources-part-1";
import type { EmulatorSourceEntry, ReleaseChannel } from "./emulator-install-sources-part-1";

export const ppssppEntries = (
  os: InstallOs,
  arch: InstallArch
): EmulatorSourceEntry[] => {
  if (os === "win32") {
    return [
      {
        type: "github",
        id: "ppsspp-install",
        binary: "ppsspp",
        repo: "hrydgard/PPSSPP",
        channel: "latest",
        channelLabel: null,
        assetPattern:
          arch === "arm64"
            ? /^PPSSPP-v.*-Windows-ARM64\.zip$/i
            : /^PPSSPP-v.*-Windows-x64\.zip$/i,
        kind: "portable-archive",
      },
    ];
  }

  if (os === "darwin") {
    return [
      {
        type: "github",
        id: "ppsspp-install",
        binary: "ppsspp",
        repo: "hrydgard/PPSSPP",
        channel: "latest",
        channelLabel: null,
        assetPattern: /^PPSSPPSDL-macOS-v.*\.zip$/i,
        kind: "portable-archive",
      },
    ];
  }

  return [
    {
      type: "github",
      id: "ppsspp-install",
      binary: "ppsspp",
      repo: "hrydgard/PPSSPP",
      channel: "latest",
      channelLabel: null,
      assetPattern:
        arch === "arm64"
          ? /^PPSSPP-v.*-anylinux-aarch64\.AppImage$/i
          : /^PPSSPP-v.*-anylinux-x86_64\.AppImage$/i,
      kind: "linux-appimage",
    },
    {
      type: "link",
      id: "ppsspp-flatpak",
      binary: "ppsspp",
      linkKind: "flatpak",
      url: "https://flathub.org/apps/org.ppsspp.PPSSPP",
    },
  ];
};

export const shadps4Entries = (
  os: InstallOs,
  arch: InstallArch
): EmulatorSourceEntry[] => {
  if (arch !== "x64" || os === "darwin") return [];

  return [
    {
      type: "github",
      id: "shadps4-install",
      binary: "shadps4",
      repo: "shadps4-emu/shadps4-qtlauncher",
      channel: "prerelease",
      channelLabel: null,
      assetPattern:
        os === "win32"
          ? /^shadPS4QtLauncher-win64-qt-.*\.zip$/i
          : /^shadPS4QtLauncher-linux-qt-.*\.zip$/i,
      kind: "portable-archive",
    },
  ];
};

export interface GithubTag {
  name: string;
}

export const DOLPHIN_REPO = "dolphin-emu/dolphin";

export const resolveDolphinOptions = async (
  os: InstallOs,
  arch: InstallArch
): Promise<ResolvedInstallOption[]> => {
  if (os === "linux") {
    return [
      {
        id: "dolphin-flatpak",
        binary: "dolphin",
        kind: "link",
        channel: null,
        downloadUrl: null,
        fileName: null,
        version: null,
        htmlUrl: null,
        linkUrl: "https://flatpak.dolphin-emu.org/releases.flatpakrepo",
        linkKind: "flatpak",
      },
    ];
  }

  try {
    const { data } = await axios.get<GithubTag[]>(
      `${GITHUB_API}/repos/${DOLPHIN_REPO}/tags?per_page=30`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "CerberusLauncher",
        },
        timeout: GITHUB_API_TIMEOUT_MS,
      }
    );
    const version = pickLatestDolphinReleaseTag(data.map((tag) => tag.name));
    const option = version
      ? buildDolphinInstallOption(version, os, arch)
      : null;

    if (option) return [option];
  } catch (error) {
    logger.error("Failed to resolve the latest Dolphin release", error);
  }

  return [
    {
      id: "dolphin-releases",
      binary: "dolphin",
      kind: "link",
      channel: null,
      downloadUrl: null,
      fileName: null,
      version: null,
      htmlUrl: null,
      linkUrl: DOLPHIN_DOWNLOADS_PAGE,
      linkKind: "release_page",
    },
  ];
};

export const githubEntries = (
  binary: EmulatorBinary,
  os: InstallOs,
  arch: InstallArch
): EmulatorSourceEntry[] => {
  if (binary === "duckstation") return duckstationEntries(os, arch);
  if (binary === "pcsx2") return pcsx2Entries(os, arch);
  if (binary === "rpcs3") return rpcs3Entries(os, arch);
  if (binary === "shadps4") return shadps4Entries(os, arch);
  if (binary === "ppsspp") return ppssppEntries(os, arch);
  return [];
};

export interface GithubAsset {
  name: string;
  browser_download_url: string;
}

export interface GithubRelease {
  tag_name: string;
  html_url: string;
  prerelease: boolean;
  draft: boolean;
  assets: GithubAsset[];
}

export const GITHUB_API = "https://api.github.com";

export const GITHUB_API_TIMEOUT_MS = 15_000;

export const GITHUB_RELEASES_PAGE_SIZE = 20;

export const fetchRelease = async (
  repo: string,
  channel: ReleaseChannel
): Promise<GithubRelease | null> => {
  const config = {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "CerberusLauncher",
    },
    timeout: GITHUB_API_TIMEOUT_MS,
  };

  try {
    if (channel === "rolling") {
      const { data } = await axios.get<GithubRelease>(
        `${GITHUB_API}/repos/${repo}/releases/tags/latest`,
        config
      );
      return data;
    }

    if (channel === "release" || channel === "latest") {
      const { data } = await axios.get<GithubRelease>(
        `${GITHUB_API}/repos/${repo}/releases/latest`,
        config
      );
      return data;
    }

    const { data } = await axios.get<GithubRelease[]>(
      `${GITHUB_API}/repos/${repo}/releases?per_page=${GITHUB_RELEASES_PAGE_SIZE}`,
      config
    );
    return data.find((release) => release.prerelease && !release.draft) ?? null;
  } catch (error) {
    logger.error(`Failed to fetch ${channel} release for ${repo}`, error);
    return null;
  }
};
