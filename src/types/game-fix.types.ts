export interface GameOnlineFix {
  id: string;
  gameTitle: string;
  targetSteamAppId?: string;
  donorAppId: number; // e.g. 480 (Spacewar)
  version: string;
  description: string;
  source: "curated" | "custom_zip";
  downloadUrl?: string;
  fileName?: string;
  requiredFiles?: string[];
  platform: "all" | "windows" | "crossover_mac";
}

export interface GameFixStatus {
  hasFixApplied: boolean;
  donorAppId?: number;
  fixSource?: "curated" | "custom_zip";
  fixAppliedAt?: string;
  hasBackup: boolean;
  gameDirectory: string | null;
  detectedBinaryPath: string | null;
  isCrossOverBottle: boolean;
  bottleName?: string;
  availableCuratedFix?: GameOnlineFix | null;
}

export interface ApplyFixResult {
  success: boolean;
  message: string;
  backupCreated: boolean;
  filesInjected: string[];
  donorAppId: number;
}
