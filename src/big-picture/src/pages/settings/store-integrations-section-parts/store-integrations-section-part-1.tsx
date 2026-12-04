import type { StoreAccount, StoreAccountsState } from "@types";
import steamLogoUrl from "../../../assets/integrations/steam.svg?url";
import epicLogoUrl from "../../../assets/integrations/epic.png";
import gogLogoUrl from "../../../assets/integrations/gog.png";
import xboxLogoUrl from "../../../assets/integrations/xbox.png";
import lunaLogoUrl from "../../../assets/integrations/amazon-luna.svg?url";
import geforceNowLogoUrl from "../../../assets/integrations/geforce-now.png";

export type StoreKey = "steam" | "epic" | "gog" | "geforce_now" | "xbox" | "luna";

export interface StoreDefinition {
  key: StoreKey;
  title: string;
  description: string;
  logoUrl: string;
  accentBg: string;
  startLogin: () => Promise<unknown>;
  syncLibrary: () => Promise<unknown>;
}

export const STORE_DEFS: StoreDefinition[] = [
  {
    key: "steam",
    title: "Steam",
    description:
      "Conecte uma ou mais contas Steam via QR Code ou senha para sincronizar biblioteca, amigos e conquistas.",
    logoUrl: steamLogoUrl,
    accentBg: "rgba(27, 40, 56, 0.7)",
    startLogin: () => window.electron.storesStartSteamQrLogin(),
    syncLibrary: () => window.electron.storesSyncSteamLibrary(),
  },
  {
    key: "epic",
    title: "Epic Games",
    description:
      "Conecte contas Epic Games para baixar jogos da loja e sincronizar conquistas.",
    logoUrl: epicLogoUrl,
    accentBg: "rgba(255, 255, 255, 0.08)",
    startLogin: () => window.electron.storesStartEpicLogin(),
    syncLibrary: () => window.electron.storesSyncEpicLibrary(),
  },
  {
    key: "gog",
    title: "GOG Galaxy",
    description:
      "Conecte contas GOG Galaxy para importar seus jogos DRM-free.",
    logoUrl: gogLogoUrl,
    accentBg: "rgba(134, 50, 138, 0.22)",
    startLogin: () => window.electron.storesStartGogLogin(),
    syncLibrary: () => window.electron.storesSyncGogLibrary(),
  },
  {
    key: "geforce_now",
    title: "NVIDIA GeForce NOW",
    description:
      "Conecte sua conta GeForce NOW dentro do Cerberus com sessão persistente, até 120 FPS / 2K / 4K e Anti-Lag AWDL0 no macOS.",
    logoUrl: geforceNowLogoUrl,
    accentBg: "rgba(118, 185, 0, 0.22)",
    startLogin: () => window.electron.storesStartGeForceNowLogin(),
    syncLibrary: () => window.electron.storesSyncGeForceNowLibrary(),
  },
  {
    key: "xbox",
    title: "Xbox Cloud Gaming",
    description:
      "Conecte contas Xbox / Game Pass Ultimate para jogar na nuvem.",
    logoUrl: xboxLogoUrl,
    accentBg: "rgba(16, 124, 16, 0.22)",
    startLogin: () => window.electron.storesStartXboxLogin(),
    syncLibrary: () => window.electron.storesSyncXboxLibrary(),
  },
  {
    key: "luna",
    title: "Amazon Luna",
    description:
      "Conecte contas Amazon Luna para streaming de jogos na nuvem.",
    logoUrl: lunaLogoUrl,
    accentBg: "rgba(145, 70, 255, 0.22)",
    startLogin: () => window.electron.storesStartLunaLogin(),
    syncLibrary: () => window.electron.storesSyncLunaLibrary(),
  },
];

export function extractAccounts(
  state: StoreAccountsState | null,
  key: StoreKey
): StoreAccount[] {
  if (!state) return [];
  const raw = state as unknown as Record<string, unknown>;
  const propPrefix = key === "geforce_now" ? "geforceNow" : key;
  const list = raw[`${propPrefix}Accounts`];
  if (Array.isArray(list) && list.length > 0) {
    return (list as Array<StoreAccount & { connected?: boolean }>).filter(
      (acc) => acc && acc.connected !== false
    );
  }
  const single = raw[propPrefix] as
    | (StoreAccount & { connected?: boolean })
    | null;
  if (single && typeof single === "object" && single.connected !== false) {
    return [single as StoreAccount];
  }
  return [];
}
