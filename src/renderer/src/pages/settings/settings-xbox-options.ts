import type {
  CloudStreamQualityProfile,
  CloudStreamServerRegion,
} from "@types";

export const QUALITY_OPTIONS: Array<{
  value: CloudStreamQualityProfile;
  label: string;
}> = [
  { value: "720p60", label: "720p @ 60 FPS (Econômico / Baixa Latência)" },
  { value: "960p60", label: "960p @ 60 FPS (Equilibrado)" },
  { value: "1080p30", label: "1080p @ 30 FPS (Alta Definição Estável)" },
  { value: "1080p60", label: "1080p @ 60 FPS (Qualidade Máxima Ultra)" },
];

export const REGION_OPTIONS: Array<{
  value: CloudStreamServerRegion;
  label: string;
  hint: string;
}> = [
  {
    value: "auto",
    label: "Automático (Inteligente por Horário de Pico)",
    hint: "Evita filas em horário de pico (17h-23h) roteando para EUA Leste, e usa Brasil fora do pico para menor ping.",
  },
  {
    value: "brazilsouth",
    label: "Brasil (São Paulo - Menor Latência)",
    hint: "Menor latência (~20ms), porém sujeito a filas nos fins de tarde e noites.",
  },
  {
    value: "eastus",
    label: "EUA Leste (Virgínia - Baixa Fila)",
    hint: "Fila zero na maioria dos dias; latência moderada (~110ms), ótimo para RPG e ação.",
  },
  {
    value: "southcentralus",
    label: "EUA Central-Sul (Texas)",
    hint: "Excelente capacidade de servidores e estabilidade.",
  },
  {
    value: "westus",
    label: "EUA Oeste (Califórnia)",
    hint: "Servidores da Costa Oeste americana.",
  },
  {
    value: "westeurope",
    label: "Europa Ocidental (Holanda)",
    hint: "Alta capacidade em datacenters europeus.",
  },
  {
    value: "northeurope",
    label: "Europa Setentrional (Irlanda)",
    hint: "Servidores da Europa do Norte.",
  },
  {
    value: "japaneast",
    label: "Japão Leste (Tóquio)",
    hint: "Alternativa asiática de alta tecnologia.",
  },
  {
    value: "australiaeast",
    label: "Austrália Leste (Sydney)",
    hint: "Servidores da Oceania.",
  },
];
