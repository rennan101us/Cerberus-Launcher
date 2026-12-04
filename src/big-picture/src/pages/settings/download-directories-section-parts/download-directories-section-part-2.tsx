import type { UserPreferences } from "@types";
import { type Dispatch, type SetStateAction } from "react";
import { buildDirectoryMenuPosition } from "./download-directories-section-part-1";
import type { DownloadDirectory, DirectoryMenuState } from "./download-directories-section-part-1";

export function openDirectoryMenuFromElement(
  element: HTMLElement,
  directory: Pick<DownloadDirectory, "path" | "title">,
  restoreFocusId: string,
  setDirectoryMenu: Dispatch<SetStateAction<DirectoryMenuState | null>>
) {
  setDirectoryMenu({
    path: directory.path,
    title: directory.title,
    visible: true,
    position: buildDirectoryMenuPosition(element),
    restoreFocusId,
  });
}

export function persistDownloadDirectoryPreferences(
  nextPreferences: Pick<
    UserPreferences,
    "downloadsPath" | "downloadDirectories" | "optionalDownloadsPaths"
  >
) {
  return globalThis.window.electron.updateUserPreferences({
    downloadsPath: nextPreferences.downloadsPath,
    downloadDirectories: nextPreferences.downloadDirectories,
    optionalDownloadsPaths: nextPreferences.optionalDownloadsPaths,
  });
}
