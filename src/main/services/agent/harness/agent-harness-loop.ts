import {
  LocalCodeModeExecutor,
  type CodeModeExecutionResult,
} from "../sandbox/code-mode-executor.js";

const CODE_BLOCK_REGEX = /```cerberus-code\s*([\s\S]*?)```/i;
const MAX_RECOVERY_STEPS = 3;

export interface HarnessTurnResult {
  finalText: string;
  stepsExecuted: number;
  executions: CodeModeExecutionResult[];
  requiresConfirmation?: {
    action: string;
    reason: string;
  };
}

export function extractCerberusCodeBlock(llmOutput: string): string | null {
  const match = CODE_BLOCK_REGEX.exec(llmOutput);
  return match?.[1]?.trim() || null;
}

export function stripCerberusCodeBlocks(llmOutput: string): string {
  return llmOutput.replace(/```cerberus-code[\s\S]*?```/gi, "").trim();
}

/**
 * Loop ReAct com Auto-Correção (Plan -> Act -> Observe -> Recover):
 * executa blocos `cerberus-code` gerados pelo LLM na sandbox local;
 * devolve resultado ou erro estruturado para o LLM concluir ou se auto-corrigir
 * (circuit breaker de até 3 passos).
 */
export class AgentHarnessLoop {
  public static async run(params: {
    initialLlmOutput: string;
    cerberusApi: Record<string, unknown>;
    continueWithObservation: (observationPrompt: string, step: number) => Promise<string>;
    maxSteps?: number;
  }): Promise<HarnessTurnResult> {
    const maxSteps = Math.min(5, Math.max(1, params.maxSteps ?? MAX_RECOVERY_STEPS));
    const executions: CodeModeExecutionResult[] = [];
    let currentOutput = params.initialLlmOutput;

    for (let step = 1; step <= maxSteps; step++) {
      const code = extractCerberusCodeBlock(currentOutput);
      if (!code) {
        return {
          finalText: stripCerberusCodeBlocks(currentOutput),
          stepsExecuted: executions.length,
          executions,
        };
      }

      const exec = await LocalCodeModeExecutor.execute(code, params.cerberusApi);
      executions.push(exec);

      if (exec.requiresConfirmation) {
        return {
          finalText:
            `Antes de prosseguir: ${exec.requiresConfirmation.reason} Deseja confirmar?`,
          stepsExecuted: executions.length,
          executions,
          requiresConfirmation: exec.requiresConfirmation,
        };
      }

      const observation = exec.ok
        ? [
            `[SANDBOX RESULT step=${step}/${maxSteps}]`,
            `status: OK (${exec.durationMs}ms)`,
            exec.logs.length > 0 ? `logs: ${exec.logs.join(" | ")}` : "",
            `result: ${JSON.stringify(exec.result ?? null).slice(0, 2500)}`,
            "Agora responda ao jogador de forma clara, natural e direta (sem bloco de código), ou emita outro bloco ```cerberus-code``` somente se precisar de mais uma etapa.",
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `[SANDBOX ERROR step=${step}/${maxSteps}]`,
            `error: ${exec.error}`,
            exec.logs.length > 0 ? `logs: ${exec.logs.join(" | ")}` : "",
            step < maxSteps
              ? "Auto-correção ativada: analise o erro acima e tente uma estratégia alternativa via ```cerberus-code```, ou explique claramente ao jogador se não houver alternativa."
              : "Limite de tentativas atingido. Explique o ocorrido ao jogador de forma clara e útil.",
          ]
            .filter(Boolean)
            .join("\n");

      currentOutput = await params.continueWithObservation(observation, step);
    }

    return {
      finalText: stripCerberusCodeBlocks(currentOutput),
      stepsExecuted: executions.length,
      executions,
    };
  }
}
