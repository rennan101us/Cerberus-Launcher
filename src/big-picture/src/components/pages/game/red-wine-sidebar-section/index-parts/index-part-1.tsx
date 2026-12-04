import type { GameShop, LibraryGame, MacCompatibilityReport } from "@types";
import { type PcRequirementsInput } from "@renderer/pages/game-details/sidebar/mac-hardware-compatibility";
import type { FocusOverrides } from "../../../../../services";

export interface RedWineSidebarSectionProps {
  shop: GameShop;
  objectId: string;
  game?: LibraryGame | null;
  pcRequirements?: PcRequirementsInput | null;
  focusNavigationOrder?: number;
  focusNavigationOverrides?: FocusOverrides;
}

export const FALLBACK_COMPAT_REPORT: MacCompatibilityReport = {
  overallRating: "UNKNOWN",
  totalReports: 0,
  chipsets: [],
  recommendedSettings: {
    graphicsBackend: "d3dmetal",
    syncMode: "msync",
    rosettaAvx: true,
    highResolutionMode: false,
    metalHud: false,
    dlssToMetalFx: true,
    forceVsync: false,
    gameMode: true,
  },
  source: "heuristic",
  lastUpdated: "",
} as unknown as MacCompatibilityReport;
