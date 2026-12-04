import type { EmulatorBinary, ResolvedInstallOption } from "@types";
import { type InstallArch, type InstallOs } from "../dolphin-install-source";
import { isKnownEmulatorBinary } from "../known-binaries";
import { fetchRelease, resolveDolphinOptions, githubEntries } from "./emulator-install-sources-part-2";
import type { GithubAssetSource } from "./emulator-install-sources-part-1";

export const resolveGithubOption = async (
  entry: GithubAssetSource
): Promise<ResolvedInstallOption> => {
  const release = await fetchRelease(entry.repo, entry.channel);

  if (!release) {
    return {
      id: entry.id,
      binary: entry.binary,
      kind: "link",
      channel: entry.channelLabel,
      downloadUrl: null,
      fileName: null,
      version: null,
      htmlUrl: null,
      linkUrl: `https://github.com/${entry.repo}/releases`,
      linkKind: "release_page",
    };
  }

  const asset = release.assets.find((candidate) =>
    entry.assetPattern.test(candidate.name)
  );

  if (!asset) {
    return {
      id: entry.id,
      binary: entry.binary,
      kind: "link",
      channel: entry.channelLabel,
      downloadUrl: null,
      fileName: null,
      version: release.tag_name,
      htmlUrl: release.html_url,
      linkUrl: release.html_url,
      linkKind: "release_page",
    };
  }

  return {
    id: entry.id,
    binary: entry.binary,
    kind: entry.kind,
    channel: entry.channelLabel,
    downloadUrl: asset.browser_download_url,
    fileName: asset.name,
    version: release.tag_name,
    htmlUrl: release.html_url,
    linkUrl: null,
    linkKind: null,
  };
};

export const normalizeArch = (arch: string): InstallArch =>
  arch === "arm64" ? "arm64" : "x64";

export const shadps4CoreSource = (os: InstallOs): GithubAssetSource => ({
  type: "github",
  id: "shadps4-core",
  binary: "shadps4",
  repo: "shadps4-emu/shadps4",
  channel: "latest",
  channelLabel: null,
  assetPattern:
    os === "win32"
      ? /^shadps4-win64-sdl-.*\.zip$/i
      : /^shadps4-linux-sdl-.*\.zip$/i,
  kind: "portable-archive",
});

export const resolveShadps4CoreOption = async (
  os: NodeJS.Platform,
  arch: string
): Promise<ResolvedInstallOption | null> => {
  if (normalizeArch(arch) !== "x64") return null;
  if (os !== "win32" && os !== "linux") return null;

  const option = await resolveGithubOption(shadps4CoreSource(os));
  return option.downloadUrl ? option : null;
};

export const resolveInstallOptions = async (
  binary: EmulatorBinary,
  os: NodeJS.Platform,
  arch: string
): Promise<ResolvedInstallOption[]> => {
  if (!isKnownEmulatorBinary(binary)) return [];
  if (os !== "win32" && os !== "linux" && os !== "darwin") return [];

  const normalizedArch = normalizeArch(arch);
  if (binary === "dolphin") {
    return resolveDolphinOptions(os, normalizedArch);
  }

  const entries = githubEntries(binary, os, normalizedArch);

  const resolved = await Promise.all(
    entries.map((entry) => {
      if (entry.type === "link") {
        return Promise.resolve<ResolvedInstallOption>({
          id: entry.id,
          binary: entry.binary,
          kind: "link",
          channel: null,
          downloadUrl: null,
          fileName: null,
          version: null,
          htmlUrl: null,
          linkUrl: entry.url,
          linkKind: entry.linkKind,
        });
      }
      return resolveGithubOption(entry);
    })
  );

  return resolved;
};
