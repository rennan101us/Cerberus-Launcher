import type { AllDebridUser } from "@types";

export interface AllDebridError {
  code: string;
  message: string;
}

export interface AllDebridApiResponse<T> {
  status: "success" | "error";
  data: T;
  error?: AllDebridError;
}

export interface AllDebridUserResponse {
  user: AllDebridUser;
}

export interface AllDebridLinkUnlockResponse {
  link: string;
  filename?: string;
  filesize?: number;
  host?: string;
  hostDomain?: string;
  id?: string;
  delayed?: number;
  streams?: unknown[];
  paws?: boolean;
}

export interface AllDebridDelayedResponse {
  status: number;
  time_left: number;
  link?: string;
}

export interface AllDebridMagnet {
  id: number;
  hash: string;
  status: string;
  statusCode?: number;
  filename?: string;
  size?: number;
}

export type AllDebridMagnetsPayload =
  | AllDebridMagnet[]
  | AllDebridMagnet
  | Record<string, AllDebridMagnet>;

export interface AllDebridMagnetUploadResponse {
  magnets: AllDebridMagnetsPayload;
}

export interface AllDebridMagnetStatusResponse {
  magnets: AllDebridMagnetsPayload;
}

export interface AllDebridMagnetFileNode {
  n?: string;
  l?: string;
  s?: number;
  e?: AllDebridMagnetFileNode[];
}

export interface AllDebridMagnetFilesItem {
  id: number | string;
  files?: AllDebridMagnetFileNode[];
  error?: AllDebridError;
}

export type AllDebridMagnetFilesPayload =
  | AllDebridMagnetFilesItem[]
  | AllDebridMagnetFilesItem
  | Record<string, AllDebridMagnetFilesItem>;

export interface AllDebridMagnetFilesResponse {
  magnets: AllDebridMagnetFilesPayload;
}

export interface AllDebridFileEntry {
  link: string;
  relativePath: string;
  size?: number;
}

export interface AllDebridDownloadInfo {
  url: string;
  filename?: string;
}

export interface AllDebridDownloadEntry {
  url: string;
  filename: string;
  size?: number;
  isLocked?: boolean;
}
