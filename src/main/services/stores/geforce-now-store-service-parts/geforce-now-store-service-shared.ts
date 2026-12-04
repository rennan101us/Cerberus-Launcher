import { GFN_PLAY_URL, buildGeForceNowLaunchUrl, extractSteamAppIdFromUrl, isRealNvidiaAuthCookie, type GeForceNowCatalogItem } from "../geforce-now-helpers";

export {
  GFN_PLAY_URL,
  buildGeForceNowLaunchUrl,
  extractSteamAppIdFromUrl,
  isRealNvidiaAuthCookie,
  type GeForceNowCatalogItem,
};

export const GFN_PUBLIC_CATALOG_URL =
  "https://static.nvidiagrid.net/supported-public-game-list/locales/gfnpc-en-US.json";

export const MAX_CATALOG_GAMES = 250;

export const FALLBACK_GFN_TITLES: GeForceNowCatalogItem[] = [
  {
    id: "100112211",
    title: "Cyberpunk 2077",
    steamUrl: "https://store.steampowered.com/app/1091500/Cyberpunk_2077/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100037111",
    title: "The Witcher 3: Wild Hunt",
    steamUrl: "https://store.steampowered.com/app/292030/The_Witcher_3_Wild_Hunt/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100516111",
    title: "Baldur's Gate 3",
    steamUrl: "https://store.steampowered.com/app/1086940/Baldurs_Gate_3/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100253111",
    title: "Apex Legends",
    steamUrl: "https://store.steampowered.com/app/1172470/Apex_Legends/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100422111",
    title: "Counter-Strike 2",
    steamUrl: "https://store.steampowered.com/app/730/CounterStrike_2/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100881111",
    title: "Monster Hunter Wilds",
    steamUrl: "https://store.steampowered.com/app/2246340/Monster_Hunter_Wilds/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100491111",
    title: "Black Myth: Wukong",
    steamUrl: "https://store.steampowered.com/app/2358720/Black_Myth_Wukong/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100352111",
    title: "Destiny 2",
    steamUrl: "https://store.steampowered.com/app/1085660/Destiny_2/",
    store: "Steam",
    status: "AVAILABLE",
  },
  {
    id: "100391111",
    title: "Alan Wake 2",
    store: "Epic",
    status: "AVAILABLE",
  },
  {
    id: "100084111",
    title: "Fortnite",
    store: "Epic",
    status: "AVAILABLE",
  },
];
