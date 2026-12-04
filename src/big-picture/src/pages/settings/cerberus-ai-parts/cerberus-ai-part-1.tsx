export const CERBERUS_AI_PRIMARY_FOCUS_ID = "settings-cerberus-ai-provider";

export type ProviderChoice = "auto" | "groq" | "google" | "nvidia";

export function maskApiKey(key: string): string {
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 6)}••••••${key.slice(-4)}`;
}
