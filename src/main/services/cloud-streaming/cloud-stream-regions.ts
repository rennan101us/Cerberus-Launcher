import type { CloudStreamServerRegion } from "@types";

export interface ServerRegionInfo {
  id: CloudStreamServerRegion;
  label: string;
  location: string;
  description: string;
}

export const CLOUD_SERVER_REGIONS: Record<CloudStreamServerRegion, ServerRegionInfo> = {
  auto: {
    id: "auto",
    label: "Automático (Inteligente)",
    location: "Dinâmico",
    description: "Alterna para EUA em horário de pico (evita filas) e Brasil fora do pico (menor ping)",
  },
  brazilsouth: {
    id: "brazilsouth",
    label: "Brasil (São Paulo)",
    location: "América do Sul",
    description: "Menor latência (~20ms), ideal fora do horário de pico",
  },
  eastus: {
    id: "eastus",
    label: "EUA Leste (Virgínia)",
    location: "América do Norte",
    description: "Fila zero na maior parte do tempo, latência moderada (~110ms)",
  },
  southcentralus: {
    id: "southcentralus",
    label: "EUA Central-Sul (Texas)",
    location: "América do Norte",
    description: "Alta capacidade e baixa fila, conexão estável (~120ms)",
  },
  westus: {
    id: "westus",
    label: "EUA Oeste (Califórnia)",
    location: "América do Norte",
    description: "Excelente para madrugada e fins de semana",
  },
  westeurope: {
    id: "westeurope",
    label: "Europa Ocidental (Holanda)",
    location: "Europa",
    description: "Alternativa rápida quando servidores americanos estão sob alta carga",
  },
  northeurope: {
    id: "northeurope",
    label: "Europa Setentrional (Irlanda)",
    location: "Europa",
    description: "Servidores europeus de alta capacidade",
  },
  japaneast: {
    id: "japaneast",
    label: "Japão Leste (Tóquio)",
    location: "Ásia",
    description: "Baixa ocupação nos horários noturnos do Brasil",
  },
  australiaeast: {
    id: "australiaeast",
    label: "Austrália Leste (Sydney)",
    location: "Oceania",
    description: "Infraestrutura alternativa da Oceania",
  },
};

const COMPETITIVE_GAME_KEYWORDS = [
  "halo",
  "cod",
  "call of duty",
  "warzone",
  "rainbow",
  "siege",
  "overwatch",
  "fifa",
  "fc 24",
  "fc 25",
  "madden",
  "nba 2k",
  "street fighter",
  "tekken",
  "mortal kombat",
  "rocket league",
  "battlefield",
  "apex",
];

export function resolveAutomaticServerRegion(
  gameTitle?: string,
  currentDate: Date = new Date()
): {
  effectiveRegion: Exclude<CloudStreamServerRegion, "auto">;
  reason: string;
} {
  const currentHour = currentDate.getHours();
  const isWeekend = currentDate.getDay() === 0 || currentDate.getDay() === 6;

  // Horários de pico no Brasil: 17h às 23h59 nos dias de semana e a partir das 13h nos fins de semana
  const isPeakHour =
    (currentHour >= 17 && currentHour <= 23) ||
    (isWeekend && currentHour >= 13 && currentHour <= 23);

  const titleLower = (gameTitle || "").toLowerCase();
  const isCompetitive = COMPETITIVE_GAME_KEYWORDS.some((kw) =>
    titleLower.includes(kw)
  );

  if (isPeakHour) {
    if (!isCompetitive) {
      return {
        effectiveRegion: "eastus",
        reason: "Horário de pico detectado (17h-23h). Roteado para EUA Leste para evitar fila.",
      };
    }
    return {
      effectiveRegion: "brazilsouth",
      reason: "Jogo competitivo em ritmo acelerado. Priorizando menor latência (Brasil).",
    };
  }

  return {
    effectiveRegion: "brazilsouth",
    reason: "Fora do horário de pico. Roteado para servidor mais próximo (Brasil).",
  };
}
