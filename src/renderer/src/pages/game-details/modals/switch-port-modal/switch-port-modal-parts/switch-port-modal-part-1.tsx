import type { Game, NxBuildEstimate, NxDependencyStatus, NxProdKeysInfo, NxReposStatus, NxTargetPlatform } from "@types";

export interface SwitchPortModalProps {
  visible: boolean;
  managedGamepad?: boolean;
  game: Game;
  onClose: () => void;
}

export interface CachedPrereqs {
  at: number;
  missingDeps: NxDependencyStatus[];
  repos: NxReposStatus;
  prodKeys: NxProdKeysInfo;
}

export const prereqsCache = new Map<NxTargetPlatform, CachedPrereqs>();

export const PREREQS_TTL_MS = 60_000;

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function getSpeedCategoryMeta(cat: NxBuildEstimate["speedCategory"]): {
  label: string;
  color: string;
} {
  switch (cat) {
    case "cached":
      return { label: "Cache Instantâneo", color: "#26d980" };
    case "fast":
      return { label: "Rápido", color: "#33bf66" };
    case "moderate":
      return { label: "Moderado", color: "#f2bf33" };
    case "heavy":
      return { label: "Pesado", color: "#f27a29" };
    case "veryHeavy":
      return { label: "Extenso", color: "#b359f2" };
  }
}
