import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { AppLogHub } from "@main/services/app-log-hub";
import { NXNATIVE_OFFICIAL_REPO_URL, NXNATIVE_UPSTREAM_REPO_URL, NxPathsService } from "../nx-paths";
import { NxRepoServiceLayer1 } from "./nx-repo-layer-1";
import { findGitBin, buildGitEnv, runGit } from "./nx-repo-shared";

export class NxRepoServiceLayer2 extends NxRepoServiceLayer1 {
  public static async cloneNxnative(
    destinationPath?: string
  ): Promise<{ ok: boolean; path: string; message: string }> {
    const resolved = await NxPathsService.resolveNxnativePath(destinationPath);
    const targetDir = destinationPath
      ? path.resolve(destinationPath)
      : resolved.path;

    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    if (
      fs.existsSync(targetDir) &&
      !fs.existsSync(path.join(targetDir, ".git"))
    ) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }

    AppLogHub.step(
      "nxnative",
      `Clonando repositório nxnative para ${targetDir}...`
    );

    const git = findGitBin();
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn(
        git,
        ["clone", "--progress", NXNATIVE_OFFICIAL_REPO_URL, targetDir],
        { env: buildGitEnv() }
      );
      const handleChunk = (buf: Buffer) => {
        const lines = buf
          .toString("utf8")
          .split(/[\r\n]+/)
          .map((l) => l.trim())
          .filter(Boolean);
        for (const l of lines) {
          AppLogHub.info("nxnative", l);
        }
      };
      child.stdout.on("data", handleChunk);
      child.stderr.on("data", handleChunk);
      child.on("close", (code) => resolve(code === 0));
      child.on("error", () => resolve(false));
    });

    if (!ok) {
      AppLogHub.warn(
        "nxnative",
        "Fallback: tentando clonar diretamente de github.com/seedds/nxnative..."
      );
      const fallback = await runGit(
        ["clone", NXNATIVE_UPSTREAM_REPO_URL, targetDir],
        undefined,
        180000
      );
      if (!fallback.ok) {
        AppLogHub.error(
          "nxnative",
          `Falha ao clonar nxnative: ${fallback.stderr}`
        );
        return { ok: false, path: targetDir, message: fallback.stderr };
      }
    } else {
      await runGit(
        ["remote", "add", "upstream", NXNATIVE_UPSTREAM_REPO_URL],
        targetDir,
        5000
      );
    }

    AppLogHub.success(
      "nxnative",
      `Repositório nxnative pronto em ${targetDir}`
    );
    return {
      ok: true,
      path: targetDir,
      message: "Repositório nxnative clonado com sucesso.",
    };
  }

  public static async syncUpstreamNxnative(): Promise<{
    ok: boolean;
    message: string;
  }> {
    const resolved = await NxPathsService.resolveNxnativePath();
    if (!resolved.isValid) {
      return {
        ok: false,
        message:
          "Repositório nxnative não encontrado. Clone ou selecione a pasta primeiro.",
      };
    }

    const repoPath = resolved.path;
    const syncScript = path.join(repoPath, "scripts", "sync_upstream.sh");

    AppLogHub.step(
      "nxnative",
      `Sincronizando upstream GitHub (seedds/nxnative) em ${repoPath}...`
    );

    if (fs.existsSync(syncScript)) {
      const result = await new Promise<{ ok: boolean; lastLine: string }>(
        (resolve) => {
          let lastLine = "";
          const child = spawn("/bin/bash", [syncScript], {
            cwd: repoPath,
            env: buildGitEnv(),
          });
          const onData = (buf: Buffer, isErr: boolean) => {
            const lines = buf
              .toString("utf8")
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean);
            for (const line of lines) {
              lastLine = line;
              AppLogHub.append(isErr ? "warning" : "info", "nxnative", line);
            }
          };
          child.stdout.on("data", (d) => onData(d, false));
          child.stderr.on("data", (d) => onData(d, true));
          child.on("close", (code) => resolve({ ok: code === 0, lastLine }));
          child.on("error", (err) =>
            resolve({ ok: false, lastLine: err.message })
          );
        }
      );

      if (result.ok) {
        AppLogHub.success(
          "nxnative",
          "Sincronização upstream do nxnative concluída com sucesso."
        );
        return {
          ok: true,
          message:
            result.lastLine || "nxnative atualizado com seedds/nxnative:main.",
        };
      }
      AppLogHub.error(
        "nxnative",
        `Erro ao sincronizar upstream nxnative: ${result.lastLine}`
      );
      return {
        ok: false,
        message: result.lastLine || "Falha na sincronização.",
      };
    }

    // Direct git fallback when scripts/sync_upstream.sh is not present
    const upCheck = await runGit(["remote", "get-url", "upstream"], repoPath);
    if (!upCheck.ok) {
      await runGit(
        ["remote", "add", "upstream", NXNATIVE_UPSTREAM_REPO_URL],
        repoPath
      );
    }
    const fetched = await runGit(
      [
        "fetch",
        "upstream",
        "+refs/heads/main:refs/remotes/upstream/main",
        "--force",
      ],
      repoPath,
      60000
    );
    if (!fetched.ok) {
      AppLogHub.error("nxnative", `Falha no fetch upstream: ${fetched.stderr}`);
      return { ok: false, message: fetched.stderr };
    }

    const merged = await runGit(
      ["merge", "--ff-only", "upstream/main"],
      repoPath,
      60000
    );
    if (!merged.ok) {
      AppLogHub.error(
        "nxnative",
        `Falha no merge fast-forward: ${merged.stderr}`
      );
      return { ok: false, message: merged.stderr };
    }

    AppLogHub.success("nxnative", "nxnative sincronizado com upstream/main.");
    return { ok: true, message: "nxnative atualizado com sucesso." };
  }
}
