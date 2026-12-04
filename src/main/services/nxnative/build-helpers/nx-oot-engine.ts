import fs from "node:fs";
import path from "node:path";
import { AppLogHub } from "@main/services/app-log-hub";
import { NXNATIVE_OOT_ENGINE_REPO_URL } from "../paths/nx-paths-shared";
import { runGit } from "../repo/nx-repo-shared";
import { patchOotFrontMacInput } from "./nx-oot-input-patch";

export interface OotEngineResolution {
  ok: boolean;
  path: string;
  usedFallback?: boolean;
  reason?: string;
}

export function isValidOotEngineDir(dirPath: string): boolean {
  return (
    fs.existsSync(path.join(dirPath, "scripts", "build_ipa_from_nsp.py")) &&
    fs.existsSync(
      path.join(dirPath, "dm", "games", "0400486024DEC000", "game.tsv")
    )
  );
}

/**
 * Ensures the dedicated macOS OoT engine build (nxnative + MetalFX + L10)
 * is available locally for Zelda: Ocarina of Time (0400486024DEC000).
 * Falls back gracefully to the standard nxnative clone if offline or git fails.
 */
export async function ensureOotEngine(
  cacheRoot: string
): Promise<OotEngineResolution> {
  const targetDir = path.join(cacheRoot, "nxnative-oot");
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });

  const hasValidRepo =
    isValidOotEngineDir(targetDir) &&
    fs.existsSync(path.join(targetDir, ".git"));

  if (hasValidRepo) {
    AppLogHub.info(
      "build",
      "[Cerberus NX Engine] Verificando atualizações da engine dedicada para Zelda: Ocarina of Time..."
    );
    const fetchRes = await runGit(
      ["fetch", "--depth", "1", "origin", "main"],
      targetDir,
      45000
    );
    if (fetchRes.ok) {
      await runGit(["reset", "--hard", "origin/main"], targetDir, 15000);
    } else {
      AppLogHub.warn(
        "build",
        `[Cerberus NX Engine] Sem acesso à rede; usando cópia local em ${targetDir}.`
      );
    }

    if (isValidOotEngineDir(targetDir)) {
      patchOotFrontMacInput(targetDir);
      return { ok: true, path: targetDir };
    }
  }

  if (fs.existsSync(targetDir) && !hasValidRepo) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }

  AppLogHub.step(
    "build",
    `[Cerberus NX Engine] Preparando engine dedicada para Zelda: Ocarina of Time em ${targetDir}...`
  );

  const cloneRes = await runGit(
    [
      "clone",
      "--depth",
      "1",
      "--branch",
      "main",
      NXNATIVE_OOT_ENGINE_REPO_URL,
      targetDir,
    ],
    undefined,
    180000
  );

  if (cloneRes.ok && isValidOotEngineDir(targetDir)) {
    patchOotFrontMacInput(targetDir);
    AppLogHub.success(
      "build",
      `[Cerberus NX Engine] Engine dedicada pronta em ${targetDir}.`
    );
    return { ok: true, path: targetDir };
  }

  const reason = "Falha ao baixar a engine dedicada.";
  AppLogHub.warn(
    "build",
    `[Cerberus NX Engine] Não foi possível preparar a engine dedicada (${reason}). Usando nxnative padrão.`
  );
  return {
    ok: false,
    path: targetDir,
    usedFallback: true,
    reason,
  };
}
