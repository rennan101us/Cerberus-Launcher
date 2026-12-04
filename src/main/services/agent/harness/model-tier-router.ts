export type AgentModelTier = "fast" | "deep";

export interface ModelTierDecision {
  tier: AgentModelTier;
  reason: string;
  temperature: number;
  maxOutputTokens: number;
}

const DEEP_COMPLEXITY_REGEX =
  /\b(repar(ar|o)|diagn[óo]stic|crash|log(s)?|port(ar|ing)?|passo\s+a\s+passo|walkthrough|detonado|estrat[ée]gia|chefe|boss|puzzle|compar(ar|e)|explic(a|ar)\s+detalhad|m[úu]ltipl|e\s+tamb[ée]m|depois\s+(baixa|instala|muda|abre))\b/i;

export function selectModelTier(input: {
  userText: string;
  hasImage?: boolean;
  isVoice?: boolean;
  recoveryAttempt?: number;
}): ModelTierDecision {
  if (input.hasImage || (input.recoveryAttempt ?? 0) > 0) {
    return {
      tier: "deep",
      reason: input.hasImage ? "multimodal-vision" : "auto-recovery-step",
      temperature: 0.35,
      maxOutputTokens: 1024,
    };
  }

  const trimmed = input.userText.trim();
  const isCompound =
    trimmed.length > 120 ||
    DEEP_COMPLEXITY_REGEX.test(trimmed) ||
    /\be\s+(favorita|baixa|instala|muda|abre|repara|porta)\b/i.test(trimmed);

  if (isCompound) {
    return {
      tier: "deep",
      reason: "complex-or-compound-request",
      temperature: 0.4,
      maxOutputTokens: 1024,
    };
  }

  return {
    tier: "fast",
    reason: input.isVoice ? "low-latency-voice" : "quick-interaction",
    temperature: 0.65,
    maxOutputTokens: 512,
  };
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Compactação automática de sessão: preserva os últimos `keepRecent` turnos intactos
 * e condensa turnos mais antigos em um resumo estruturado compacto.
 */
export function compactConversationHistory(
  history: ChatTurn[],
  keepRecent = 8
): { summary: string; recent: ChatTurn[] } {
  if (history.length <= keepRecent) {
    return { summary: "", recent: history };
  }

  const older = history.slice(0, history.length - keepRecent);
  const recent = history.slice(-keepRecent);

  const highlights = older
    .slice(-12)
    .map((t) => {
      const prefix = t.role === "user" ? "Jogador" : "Cerberus";
      const snippet = t.content.replace(/\s+/g, " ").trim().slice(0, 140);
      return `- ${prefix}: ${snippet}${t.content.length > 140 ? "..." : ""}`;
    })
    .join("\n");

  return {
    summary: `Resumo compactado de turnos anteriores (${older.length} mensagens):\n${highlights}`,
    recent,
  };
}
