import type { GameOnlineFix } from "@types";

export const CURATED_ONLINE_FIXES: GameOnlineFix[] = [
  {
    id: "spacewar-generic-coop",
    gameTitle: "Generic Steamworks Spacewar Co-op Fix",
    donorAppId: 480,
    version: "1.0.0",
    description: "Fix universal de emulação Steamworks para partidas Coop via Spacewar (AppID 480).",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "lethal-company-coop",
    gameTitle: "Lethal Company",
    targetSteamAppId: "1966720",
    donorAppId: 480,
    version: "v64",
    description: "Fix online oficial de coop para Lethal Company com lobbies via AppID 480.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "palworld-coop",
    gameTitle: "Palworld",
    targetSteamAppId: "1623730",
    donorAppId: 480,
    version: "v0.3.8",
    description: "Fix multiplayer dedicado e coop para Palworld via servidores Steam e Spacewar.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "content-warning-coop",
    gameTitle: "Content Warning",
    targetSteamAppId: "2881650",
    donorAppId: 480,
    version: "1.13",
    description: "Fix online coop para Content Warning com lobbies públicos e privados na Steam.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "it-takes-two-coop",
    gameTitle: "It Takes Two",
    targetSteamAppId: "1426210",
    donorAppId: 480,
    version: "1.0.0",
    description: "Fix coop em duas pessoas via Steam Friend Pass e Spacewar.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "phasmophobia-coop",
    gameTitle: "Phasmophobia",
    targetSteamAppId: "739630",
    donorAppId: 480,
    version: "0.10.5",
    description: "Fix de coop para 4 jogadores com servidor Steam SDR e chat por voz.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "valheim-coop",
    gameTitle: "Valheim",
    targetSteamAppId: "892970",
    donorAppId: 480,
    version: "0.218.21",
    description: "Fix para servidores dedicados e lobbies coop de Valheim via Steam P2P.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
  {
    id: "risk-of-rain-2-coop",
    gameTitle: "Risk of Rain 2",
    targetSteamAppId: "632360",
    donorAppId: 480,
    version: "1.3.4",
    description: "Fix coop online para Risk of Rain 2 com suporte a Steam Matchmaking.",
    source: "curated",
    platform: "all",
    requiredFiles: ["steam_api64.dll", "OnlineFix.ini", "steam_appid.txt"],
  },
];

export function findCuratedFix(
  targetAppId?: string | null,
  gameTitle?: string | null
): GameOnlineFix | null {
  if (targetAppId) {
    const byAppId = CURATED_ONLINE_FIXES.find(
      (f) => f.targetSteamAppId && f.targetSteamAppId === targetAppId
    );
    if (byAppId) return byAppId;
  }

  if (gameTitle) {
    const normalized = gameTitle.toLowerCase().trim();
    const byTitle = CURATED_ONLINE_FIXES.find(
      (f) =>
        f.id !== "spacewar-generic-coop" &&
        (normalized.includes(f.gameTitle.toLowerCase()) ||
          f.gameTitle.toLowerCase().includes(normalized))
    );
    if (byTitle) return byTitle;
  }

  // Fallback to generic spacewar co-op fix
  return (
    CURATED_ONLINE_FIXES.find((f) => f.id === "spacewar-generic-coop") ?? null
  );
}
