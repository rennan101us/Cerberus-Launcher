import type { GameShop } from "../game.types";

export interface EmulatorInstallResult {
  ok: boolean;
  path?: string;
  reason?: string;
}

export type Ps4PkgFailure =
  | "not_update"
  | "unsupported"
  | "no_game_folder"
  | "other_game"
  | "not_newer"
  | "no_space"
  | "keys_unavailable"
  | "game_running"
  | "cancelled"
  | "busy"
  | "failed";

export type Ps4PkgAccept = "update" | "any";

export type Ps4PkgJobMode = "update" | "extract";

export type Ps4PkgCheck =
  | {
      ok: true;
      mode: Ps4PkgJobMode;
      version: string | null;
      currentVersion: string | null;
    }
  | { ok: false; reason: Ps4PkgFailure };

export interface Ps4PkgResult {
  ok: boolean;
  reason?: Ps4PkgFailure;
  version?: string | null;
}

export interface Ps4PkgJobEvent {
  shop: GameShop;
  objectId: string;
  title: string;
  mode: Ps4PkgJobMode;
  phase: "start" | "progress" | "done" | "error" | "cancelled";
  progress: number;
  version?: string | null;
  currentVersion?: string | null;
  reason?: Ps4PkgFailure;
}
