import { Downloader } from "@shared";
import type { GameRepack, TorrentFile, TorrentFilesResponse } from "@types";

export interface DownloadSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  startDownload: (
    repack: GameRepack,
    downloader: Downloader,
    downloadPath: string,
    automaticallyExtract: boolean,
    addToQueueOnly?: boolean,
    fileIndices?: number[],
    selectedFilesSize?: number | null,
    automaticallyDeleteArchiveFiles?: boolean,
    signal?: AbortSignal
  ) => Promise<{ ok: boolean; error?: string }>;
  repack: GameRepack | null;
}

export type TorrentSortColumn = "name" | "size" | "downloading";

export type TorrentSortDirection = "asc" | "desc";

export const parseTorrentSortOption = (
  value: string
): { column: TorrentSortColumn; direction: TorrentSortDirection } => {
  const [column, direction] = value.split("_");

  if (
    (column === "name" || column === "size" || column === "downloading") &&
    (direction === "asc" || direction === "desc")
  ) {
    return { column, direction };
  }

  return { column: "name", direction: "asc" };
};

export interface TorrentFolderNode {
  id: string;
  name: string;
  parentId: string | null;
  childFolderIds: string[];
  directFileIndices: number[];
  allFileIndices: number[];
  totalSize: number;
}

export type TorrentTreeRow =
  | {
      key: string;
      type: "folder";
      folderId: string;
      depth: number;
      name: string;
      totalSize: number;
      selectedCount: number;
      totalCount: number;
      expanded: boolean;
    }
  | {
      key: string;
      type: "file";
      file: TorrentFile;
      depth: number;
      name: string;
      selected: boolean;
    };

export type FolderTorrentTreeRow = Extract<TorrentTreeRow, { type: "folder" }>;

export type FileTorrentTreeRow = Extract<TorrentTreeRow, { type: "file" }>;

export interface TorrentTreeData {
  ROOT_ID: string;
  folders: Map<string, TorrentFolderNode>;
  rootFolderIds: string[];
  rootFileIndices: number[];
  fileNameByIndex: Map<number, string>;
}

export const ROOT_TORRENT_FOLDER_ID = "__root__";

export const createTorrentFolderNode = (
  id: string,
  name: string,
  parentId: string | null
): TorrentFolderNode => ({
  id,
  name,
  parentId,
  childFolderIds: [],
  directFileIndices: [],
  allFileIndices: [],
  totalSize: 0,
});

export const addFileToTorrentTree = (
  file: TorrentFile,
  folders: Map<string, TorrentFolderNode>,
  fileNameByIndex: Map<number, string>
) => {
  const rootNode = folders.get(ROOT_TORRENT_FOLDER_ID);
  if (!rootNode) return;

  const normalizedPath = file.path.replaceAll("\\", "/");
  const pathParts = normalizedPath.split("/").filter(Boolean);
  const fileName = pathParts.at(-1) ?? file.path;
  fileNameByIndex.set(file.index, fileName);

  if (pathParts.length <= 1) {
    rootNode.directFileIndices.push(file.index);
    return;
  }

  let parentFolderId = ROOT_TORRENT_FOLDER_ID;
  let folderPath = "";

  pathParts.slice(0, -1).forEach((segment) => {
    folderPath = folderPath ? `${folderPath}/${segment}` : segment;

    if (!folders.has(folderPath)) {
      folders.set(
        folderPath,
        createTorrentFolderNode(
          folderPath,
          segment,
          parentFolderId === ROOT_TORRENT_FOLDER_ID ? null : parentFolderId
        )
      );
      folders.get(parentFolderId)?.childFolderIds.push(folderPath);
    }

    parentFolderId = folderPath;
  });

  folders.get(parentFolderId)?.directFileIndices.push(file.index);
};

export const computeTorrentFolderInfo = (
  folderId: string,
  folders: Map<string, TorrentFolderNode>,
  torrentFilesByIndex: Map<number, TorrentFile>
): number[] => {
  const folder = folders.get(folderId);
  if (!folder) return [];

  const nestedFileIndices = folder.childFolderIds.flatMap((childFolderId) =>
    computeTorrentFolderInfo(childFolderId, folders, torrentFilesByIndex)
  );

  folder.allFileIndices = [...folder.directFileIndices, ...nestedFileIndices];
  folder.totalSize = folder.allFileIndices.reduce(
    (sum, index) => sum + (torrentFilesByIndex.get(index)?.length ?? 0),
    0
  );

  return folder.allFileIndices;
};

export const buildTorrentTreeData = (
  torrentFiles: TorrentFile[],
  torrentFilesByIndex: Map<number, TorrentFile>
): TorrentTreeData => {
  const folders = new Map<string, TorrentFolderNode>();
  const rootNode = createTorrentFolderNode(ROOT_TORRENT_FOLDER_ID, "", null);
  const fileNameByIndex = new Map<number, string>();

  folders.set(ROOT_TORRENT_FOLDER_ID, rootNode);
  torrentFiles.forEach((file) => {
    addFileToTorrentTree(file, folders, fileNameByIndex);
  });

  computeTorrentFolderInfo(
    ROOT_TORRENT_FOLDER_ID,
    folders,
    torrentFilesByIndex
  );

  return {
    ROOT_ID: ROOT_TORRENT_FOLDER_ID,
    folders,
    rootFolderIds: [...rootNode.childFolderIds],
    rootFileIndices: [...rootNode.directFileIndices],
    fileNameByIndex,
  };
};

export const getProviderTorrentFiles = (
  magnetUri: string,
  downloader: Downloader | null
) => {
  if (downloader === Downloader.Torrent) {
    return window.electron.getTorrentFiles(magnetUri);
  }

  return window.electron.getDebridFiles(magnetUri, downloader!);
};

export const MAX_CACHED_TORRENT_MANIFESTS = 20;

export const rememberTorrentFiles = (
  cache: Map<string, TorrentFilesResponse>,
  downloader: Downloader | null,
  key: string,
  files: TorrentFilesResponse
) => {
  if (cache.size >= MAX_CACHED_TORRENT_MANIFESTS) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  if (downloader === Downloader.Torrent) cache.set(key, files);
};
