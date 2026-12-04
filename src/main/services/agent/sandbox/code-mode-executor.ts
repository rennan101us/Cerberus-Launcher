import vm from "node:vm";

export interface CodeModeExecutionResult {
  ok: boolean;
  result?: unknown;
  logs: string[];
  error?: string;
  durationMs: number;
  requiresConfirmation?: {
    action: string;
    reason: string;
  };
}

export class DestructiveActionGuardError extends Error {
  public readonly action: string;
  public readonly reason: string;

  constructor(action: string, reason: string) {
    super(`Confirmação necessária para ação destrutiva: ${action}`);
    this.name = "DestructiveActionGuardError";
    this.action = action;
    this.reason = reason;
  }
}

const DEFAULT_TIMEOUT_MS = 15_000;
const FORBIDDEN_PATTERNS = [
  /\brequire\s*\(/,
  /\bprocess\b/,
  /\bchild_process\b/,
  /\bFunction\s*\(/,
  /\beval\s*\(/,
  /\b__proto__\b/,
  /\bconstructor\s*\[\s*["']constructor["']\s*\]/,
];

/**
 * Executor local e gratuito inspirado no Cloudflare Code Mode:
 * executa scripts curtos gerados pelo LLM em contexto V8 isolado,
 * expondo exclusivamente a API tipada `cerberus` da sandbox.
 */
export class LocalCodeModeExecutor {
  public static async execute(
    rawCode: string,
    cerberusApi: Record<string, unknown>,
    options?: { timeoutMs?: number }
  ): Promise<CodeModeExecutionResult> {
    const started = Date.now();
    const logs: string[] = [];
    const code = rawCode
      .replace(/^```(?:ts|typescript|js|javascript)?\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    if (!code) {
      return {
        ok: false,
        logs,
        error: "Nenhum código foi fornecido para execução.",
        durationMs: Date.now() - started,
      };
    }

    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(code)) {
        return {
          ok: false,
          logs,
          error: "Código bloqueado pela política de segurança da sandbox Cerberus.",
          durationMs: Date.now() - started,
        };
      }
    }

    const sandboxConsole = Object.freeze({
      log: (...args: unknown[]) => {
        logs.push(
          args
            .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
            .join(" ")
            .slice(0, 500)
        );
      },
      warn: (...args: unknown[]) => {
        logs.push(
          "[warn] " +
            args
              .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
              .join(" ")
              .slice(0, 500)
        );
      },
    });

    const context = vm.createContext(
      Object.freeze({
        cerberus: cerberusApi,
        console: sandboxConsole,
        JSON,
        Math,
        Date,
        Array,
        Object,
        String,
        Number,
        Boolean,
        RegExp,
        Promise,
        Map,
        Set,
      }),
      {
        codeGeneration: { strings: false, wasm: false },
      }
    );

    const timeoutMs = Math.min(30_000, Math.max(1000, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS));
    const wrapped = `(async () => {\n${code}\n})()`;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const script = new vm.Script(wrapped, {
        filename: "cerberus-code-mode.vm.js",
      });
      const promise = script.runInContext(context, { timeout: timeoutMs });

      const rawResult = await Promise.race([
        Promise.resolve(promise),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Timeout da sandbox após ${timeoutMs}ms.`)),
            timeoutMs
          );
        }),
      ]);

      let normalizedResult: unknown = rawResult;
      if (rawResult !== undefined) {
        try {
          normalizedResult = JSON.parse(JSON.stringify(rawResult));
        } catch {
          normalizedResult = String(rawResult);
        }
      }

      return {
        ok: true,
        result: normalizedResult,
        logs,
        durationMs: Date.now() - started,
      };
    } catch (err: any) {
      if (err instanceof DestructiveActionGuardError || err?.name === "DestructiveActionGuardError") {
        return {
          ok: false,
          logs,
          error: err.message,
          requiresConfirmation: {
            action: err.action || "destructive_action",
            reason: err.reason || err.message,
          },
          durationMs: Date.now() - started,
        };
      }
      return {
        ok: false,
        logs,
        error: err?.message || String(err),
        durationMs: Date.now() - started,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
