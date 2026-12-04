
export type { DownloadSourceCandidate } from "../agent-download-sources.js";

export const WINE_TOOLS_INDEX = [
  {
    id: "steam",
    name: "Steam (Windows)",
    description:
      "Cliente oficial da Valve para Windows com suporte a D3DMetal e DXMT na garrafa CrossOver.",
  },
  {
    id: "epic",
    name: "Epic Games Launcher",
    description:
      "Launcher oficial da Epic Games para Windows (jogos grátis semanais e biblioteca Unreal Engine).",
  },
  {
    id: "gog",
    name: "GOG Galaxy",
    description: "Plataforma livre de DRM da CD Projekt com saves em nuvem via BloodWine.",
  },
  {
    id: "battlenet",
    name: "Battle.net",
    description: "Launcher oficial da Blizzard (Diablo IV, Overwatch 2, World of Warcraft).",
  },
  {
    id: "ea",
    name: "EA App",
    description: "Cliente da Electronic Arts para Windows via garrafa CrossOver.",
  },
  {
    id: "ubisoft",
    name: "Ubisoft Connect",
    description: "Launcher oficial da Ubisoft para Windows com suporte a D3DMetal.",
  },
];

export type CerberusCatalogueTab =
  | "all"
  | "games"
  | "mac-native"
  | "switch1"
  | "switch2"
  | "crossover-tools";
