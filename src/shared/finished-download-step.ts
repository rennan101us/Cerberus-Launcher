import type { Download, LibraryGame } from "@types";
import { Downloader, FILE_EXTENSIONS_TO_EXTRACT } from "./constants.js";
import { platformToSystem } from "./platform-to-system.js";

export type FinishedDownloadStep =
  | "extracting"
  | "extract"
  | "play"
  | "port"
  | "installing"
  | "install"
  | "select-executable";

export const getFinishedDownload = (
  game: LibraryGame | null | undefined
): Download | null => {
  const download = game?.download;

  if (download?.progress !== 1) return null;
  if (
    download.downloader === Downloader.Epic ||
    download.downloader === Downloader.Steam ||
    (download.downloader === Downloader.Gog && download.status !== "complete")
  ) {
    return null;
  }

  return download;
};

export const isUnextractedArchive = (download: Download) => {
  const folderName = download.folderName?.toLowerCase();

  return (
    !!folderName &&
    FILE_EXTENSIONS_TO_EXTRACT.some((extension) =>
      folderName.endsWith(extension)
    )
  );
};

const isUnextractedPs4Pkg = (game: LibraryGame, download: Download) =>
  platformToSystem(game.platform) === "ps4" &&
  !!download.folderName?.toLowerCase().endsWith(".pkg");

const INSTALLER_EXE_BASENAME_RE =
  /^(?:setup|install|installer|unins(?:tall)?\d*)(?:[_\-. ].*)?\.exe$/i;

const isInstallerExecutablePath = (executablePath: string): boolean => {
  const normalized = executablePath.replaceAll("\\", "/");
  const baseName = normalized.split("/").pop() ?? "";
  return INSTALLER_EXE_BASENAME_RE.test(baseName);
};

export const getFinishedDownloadStep = (
  game: LibraryGame,
  hasInstaller: boolean
): FinishedDownloadStep | null => {
  const download = getFinishedDownload(game);

  if (!download) return null;
  if (download.extracting) return "extracting";
  if (game.executablePath && !isInstallerExecutablePath(game.executablePath)) {
    return "play";
  }
  if (game.shop === "switch1" || game.shop === "switch2") {
    return game.switchPortedAppPath ? "play" : "port";
  }
  if (game.shop === "launchbox") {
    if ((game.discs?.length ?? 0) > 0) return "play";
    return isUnextractedPs4Pkg(game, download) ? "extract" : null;
  }
  if (isUnextractedArchive(download)) return "extract";
  if (download.installerRunning) return "installing";
  if (hasInstaller && !download.installerLaunched) return "install";

  return "select-executable";
};
