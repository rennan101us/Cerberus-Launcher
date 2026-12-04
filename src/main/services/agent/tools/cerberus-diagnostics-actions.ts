import fs from "node:fs/promises";
import path from "node:path";

export interface DiagnosticsLogResult {
  ok: boolean;
  sourceFile?: string;
  logSnippet: string;
}

export class CerberusDiagnosticsActions {
  private static customLogsDirForTests: string | null = null;

  public static setLogsDirForTests(dir?: string | null): void {
    this.customLogsDirForTests = dir ?? null;
  }

  private static async resolveLogsDirs(): Promise<string[]> {
    if (this.customLogsDirForTests) return [this.customLogsDirForTests];
    const dirs: string[] = [];
    try {
      const electron = await import("electron");
      const app = electron.app || (electron.default as any)?.app;
      if (app?.getPath) {
        try {
          dirs.push(app.getPath("logs"));
        } catch {}
        try {
          dirs.push(path.join(app.getPath("userData"), "logs"));
        } catch {}
      }
    } catch {}
    return Array.from(new Set(dirs));
  }

  /**
   * Lê as últimas linhas relevantes dos logs do launcher/CrossOver/emulador
   * para permitir diagnóstico ativo e auto-reparo pela Cerberus.
   */
  public static async readGameLogs(
    gameTitle?: string,
    maxLines = 60
  ): Promise<DiagnosticsLogResult> {
    const dirs = await this.resolveLogsDirs();
    const candidates: Array<{ file: string; mtimeMs: number }> = [];

    for (const dir of dirs) {
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile() || !/\.(log|txt)$/i.test(entry.name)) continue;
          const full = path.join(dir, entry.name);
          const stat = await fs.stat(full).catch(() => null);
          if (stat) candidates.push({ file: full, mtimeMs: stat.mtimeMs });
        }
      } catch {}
    }

    if (candidates.length === 0) {
      return {
        ok: true,
        logSnippet: "Nenhum arquivo de log recente encontrado.",
      };
    }

    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const chosen = candidates[0];

    try {
      const raw = await fs.readFile(chosen.file, "utf8");
      const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const q = (gameTitle || "").toLowerCase().trim();
      const filtered = q
        ? lines.filter(
            (l) =>
              l.toLowerCase().includes(q) ||
              /\b(error|err|fail|crash|exception|wine|crossover|d3dmetal|dxvk|vk_error)\b/i.test(
                l
              )
          )
        : lines;

      const slice = (filtered.length > 0 ? filtered : lines).slice(
        -Math.max(10, Math.min(120, maxLines))
      );

      return {
        ok: true,
        sourceFile: path.basename(chosen.file),
        logSnippet: slice.join("\n").slice(0, 4500),
      };
    } catch (err: any) {
      return {
        ok: false,
        logSnippet: err?.message || "Falha ao ler arquivo de log.",
      };
    }
  }
}
