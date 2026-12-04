import fs from "node:fs/promises";
import path from "node:path";

export type CerberusPolicyMode = "balanced" | "autonomous";

export type CerberusActionRisk =
  | "read"
  | "safe_action"
  | "mutating_action"
  | "destructive";

export interface PolicyDecision {
  allowed: boolean;
  requiresConfirmation: boolean;
  reason: string;
}

/**
 * Policy Engine inspirado no gemini-cli:
 * - balanced (padrão): read/safe_action automáticos; mutating_action pede resumo+confirmação; destructive sempre protegido.
 * - autonomous: read/safe_action/mutating_action automáticos; destructive continua exigindo confirmação explícita.
 */
export function evaluateAgentPolicy(
  risk: CerberusActionRisk,
  mode: CerberusPolicyMode = "balanced"
): PolicyDecision {
  if (risk === "read" || risk === "safe_action") {
    return {
      allowed: true,
      requiresConfirmation: false,
      reason: "Ação de leitura ou ajuste seguro liberada automaticamente.",
    };
  }

  if (risk === "destructive") {
    return {
      allowed: true,
      requiresConfirmation: true,
      reason: "Ação destrutiva (exclusão de jogo, save ou garrafa) sempre exige confirmação explícita.",
    };
  }

  // mutating_action (download, instalação, troca de backend CrossOver, edição de config)
  if (mode === "autonomous") {
    return {
      allowed: true,
      requiresConfirmation: false,
      reason: "Modo Autônomo ativo: ação executada automaticamente.",
    };
  }

  return {
    allowed: true,
    requiresConfirmation: true,
    reason: "Modo Equilibrado: apresentar resumo completo e aguardar confirmação do jogador.",
  };
}

/**
 * Cria backup automático antes de qualquer edição de arquivo de configuração (.ini/.cfg/.json) ou save.
 */
export async function backupFileBeforeAutoFix(filePath: string): Promise<string> {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(dir, `${base}.cerberus-bak-${stamp}${ext}`);
  await fs.copyFile(filePath, backupPath);
  return backupPath;
}
