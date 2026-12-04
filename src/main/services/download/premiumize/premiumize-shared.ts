export interface PremiumizeBaseResponse {
  status: "success" | "error";
  message?: string;
  error?: string;
}

export interface PremiumizeDirectDlContent {
  path: string;
  size: number;
  link: string;
  stream_link?: string;
  transcode_status?: string;
}

export interface PremiumizeDirectDlResponse extends PremiumizeBaseResponse {
  location?: string;
  filename?: string;
  filesize?: number;
  content?: PremiumizeDirectDlContent[];
}

export interface PremiumizeTransferCreateResponse extends PremiumizeBaseResponse {
  id?: string;
  name?: string;
  type?: string;
}

export interface PremiumizeTransfer {
  id: string;
  name: string;
  message?: string;
  status: string;
  progress: number;
  src?: string;
  folder_id?: string;
  file_id?: string;
}

export interface PremiumizeTransferListResponse extends PremiumizeBaseResponse {
  transfers?: PremiumizeTransfer[];
}

export interface PremiumizeFolderItem {
  id: string;
  name: string;
  type: "file" | "folder";
  size?: number;
  created_at?: number;
  mime_type?: string;
  transcode_status?: string;
  link?: string;
  stream_link?: string;
  virus_scan?: string;
}

export interface PremiumizeFolderListResponse extends PremiumizeBaseResponse {
  content?: PremiumizeFolderItem[];
  name?: string;
  parent_id?: string;
  folder_id?: string;
}

export interface PremiumizeZipResponse extends PremiumizeBaseResponse {
  location?: string;
}

export interface PremiumizeCacheCheckResponse extends PremiumizeBaseResponse {
  response?: boolean[];
  transcoded?: boolean[];
  filename?: string[];
  filesize?: string[];
}
