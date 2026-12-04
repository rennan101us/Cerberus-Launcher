import type { CerberusAgentMessage } from "@types";

export const electron = (globalThis as any).electron;

export const WELCOME_MESSAGE: CerberusAgentMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Olá! Sou a Cerberus, sua assistente no launcher. Posso ajudar com dicas de jogos, soluções de fases, downloads e gerenciamento da sua biblioteca. Como posso ajudar?",
  timestamp: Date.now(),
};

export function loadStoredMessages(): CerberusAgentMessage[] {
  try {
    const isPinnedStr = localStorage.getItem("cerberus:agent:is-pinned");
    const isPinned = isPinnedStr !== null ? isPinnedStr === "true" : true;
    if (!isPinned) return [WELCOME_MESSAGE];

    const raw = localStorage.getItem("cerberus:agent:chat-history");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}
  return [WELCOME_MESSAGE];
}

export function MicSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  );
}

export function StopSquareSvg({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <rect x="4" y="4" width="16" height="16" rx="2" />
    </svg>
  );
}
