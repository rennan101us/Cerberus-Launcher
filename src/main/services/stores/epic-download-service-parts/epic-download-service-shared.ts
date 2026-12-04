import type { StoreDownloadProgress } from "@types";

export interface ActiveEpicDownload {
  appName: string;
  title: string;
  abortController: AbortController;
  cancelled: boolean;
  progress: StoreDownloadProgress;
}

export interface LegendaryDryRunJson {
  game_directory?: string;
  game_executable?: string;
  working_directory?: string;
  game_parameters?: string[];
  user_parameters?: string[];
  egl_parameters?: string[];
  environment?: Record<string, string>;
}
