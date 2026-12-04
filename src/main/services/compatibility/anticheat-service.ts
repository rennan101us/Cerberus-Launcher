export type AntiCheatVerdict =
  | "supported"
  | "online_blocked"
  | "kernel_blocked"
  | "unknown";

export interface AntiCheatInfo {
  verdict: AntiCheatVerdict;
  antiCheatName?: string;
  label: string;
  details?: string;
  blocksMac: boolean;
}

interface AntiCheatEntry {
  appIds?: string[];
  titles: string[];
  verdict: Exclude<AntiCheatVerdict, "unknown">;
  antiCheatName: string;
  details?: string;
}

const normalizeTitle = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[™®©:!?'".,\-_/()[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Curated high-signal subset from Are We Anti-Cheat Yet? / highball-db (MIT)
 * focused on major titles that block macOS/Wine or restrict online play.
 */
const ANTICHEAT_CATALOG: AntiCheatEntry[] = [
  {
    appIds: ["1172470"],
    titles: ["apex legends"],
    verdict: "kernel_blocked",
    antiCheatName: "Easy Anti-Cheat (Kernel)",
    details: "Bloqueado oficialmente em ambientes Wine/Proton/macOS.",
  },
  {
    appIds: ["1938090", "2933620", "2519060"],
    titles: ["call of duty", "call of duty warzone", "call of duty black ops 6"],
    verdict: "kernel_blocked",
    antiCheatName: "RICOCHET Anti-Cheat",
    details: "Driver kernel-level incompatível com macOS.",
  },
  {
    appIds: ["1085660"],
    titles: ["destiny 2"],
    verdict: "kernel_blocked",
    antiCheatName: "BattlEye",
    details: "Bungie bloqueia explicitamente execução via Wine/CrossOver.",
  },
  {
    appIds: ["271590", "3240220"],
    titles: ["grand theft auto v", "gta v", "grand theft auto v enhanced"],
    verdict: "online_blocked",
    antiCheatName: "BattlEye",
    details: "Modo história funciona; GTA Online bloqueado no macOS/Wine.",
  },
  {
    appIds: ["578080"],
    titles: ["pubg battlegrounds", "pubg"],
    verdict: "kernel_blocked",
    antiCheatName: "BattlEye / Zakynthos",
  },
  {
    appIds: ["359550"],
    titles: ["tom clancy s rainbow six siege", "rainbow six siege"],
    verdict: "kernel_blocked",
    antiCheatName: "BattlEye",
  },
  {
    appIds: ["1517290", "1238810", "1238840"],
    titles: ["battlefield 2042", "battlefield v", "battlefield 1"],
    verdict: "kernel_blocked",
    antiCheatName: "EA Javelin Anti-Cheat",
  },
  {
    appIds: ["2195250", "2669320"],
    titles: ["ea sports fc 24", "ea sports fc 25"],
    verdict: "kernel_blocked",
    antiCheatName: "EA Javelin Anti-Cheat",
  },
  {
    appIds: ["2073850"],
    titles: ["the finals"],
    verdict: "online_blocked",
    antiCheatName: "Easy Anti-Cheat",
    details: "Partidas online frequentemente desconectam no Wine/macOS.",
  },
  {
    appIds: ["1599340"],
    titles: ["lost ark"],
    verdict: "kernel_blocked",
    antiCheatName: "Easy Anti-Cheat",
  },
  {
    appIds: ["252490"],
    titles: ["rust"],
    verdict: "online_blocked",
    antiCheatName: "Easy Anti-Cheat",
    details: "Servidores oficiais com EAC bloqueiam clientes Wine.",
  },
  {
    appIds: ["1245620"],
    titles: ["elden ring"],
    verdict: "online_blocked",
    antiCheatName: "Easy Anti-Cheat",
    details: "Campanha offline funciona normalmente; online pode exigir modo offline.",
  },
  {
    titles: ["valorant", "league of legends"],
    verdict: "kernel_blocked",
    antiCheatName: "Riot Vanguard",
    details: "Requer driver de kernel Windows no boot.",
  },
  {
    titles: ["fortnite"],
    verdict: "kernel_blocked",
    antiCheatName: "Easy Anti-Cheat / BattlEye",
    details: "Versão Windows bloqueada em Wine/macOS.",
  },
  {
    appIds: ["730"],
    titles: ["counter strike 2", "cs2"],
    verdict: "supported",
    antiCheatName: "VAC",
  },
  {
    appIds: ["1091500"],
    titles: ["cyberpunk 2077"],
    verdict: "supported",
    antiCheatName: "Nenhum",
  },
  {
    appIds: ["1086940"],
    titles: ["baldur s gate 3"],
    verdict: "supported",
    antiCheatName: "Nenhum",
  },
];

const byAppId = new Map<string, AntiCheatEntry>();
const byTitle = new Map<string, AntiCheatEntry>();

for (const entry of ANTICHEAT_CATALOG) {
  for (const id of entry.appIds ?? []) {
    byAppId.set(id, entry);
  }
  for (const title of entry.titles) {
    byTitle.set(normalizeTitle(title), entry);
  }
}

const VERDICT_LABELS: Record<AntiCheatVerdict, string> = {
  supported: "Compatível (sem bloqueio de anti-cheat)",
  online_blocked: "Modo online provavelmente falhará no Mac",
  kernel_blocked: "Não roda no Mac (anti-cheat kernel)",
  unknown: "Sem restrições conhecidas de anti-cheat",
};

export class AntiCheatService {
  public static check(params: {
    appId?: string;
    title?: string;
  }): AntiCheatInfo {
    const appId = params.appId?.trim();
    const matched =
      (appId ? byAppId.get(appId) : undefined) ??
      (params.title ? byTitle.get(normalizeTitle(params.title)) : undefined);

    if (!matched) {
      return {
        verdict: "unknown",
        label: VERDICT_LABELS.unknown,
        blocksMac: false,
      };
    }

    return {
      verdict: matched.verdict,
      antiCheatName: matched.antiCheatName,
      label: VERDICT_LABELS[matched.verdict],
      details: matched.details,
      blocksMac: matched.verdict === "kernel_blocked",
    };
  }
}
