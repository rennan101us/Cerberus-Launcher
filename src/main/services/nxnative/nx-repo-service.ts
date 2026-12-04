import fs from "node:fs";
import path from "node:path";
import { AppLogHub } from "@main/services/app-log-hub";
import { NX2ANDROID_REPO_URL, NxPathsService } from "./nx-paths";
import { NxRepoServiceLayer2 } from "./repo/nx-repo-layer-2";
import { execFileAsync, NX2A_ARCHIVE_URL, NX2A_SYNC_SHA_FILE, runGit } from "./repo/nx-repo-shared";
export * from "./repo/nx-repo-shared";

export class NxRepoService extends NxRepoServiceLayer2 {
  private static lastAutoSyncCheckAt = 0;

  public static resetAutoSyncCooldownForTests(): void {
    this.lastAutoSyncCheckAt = 0;
  }

  public static async autoSyncUpstreamNxnativeIfBehind(
    minIntervalMs = 6 * 60 * 60 * 1000
  ): Promise<{ ok: boolean; synced: boolean; message: string }> {
    const now = Date.now();
    if (
      this.lastAutoSyncCheckAt > 0 &&
      now - this.lastAutoSyncCheckAt < minIntervalMs
    ) {
      return {
        ok: true,
        synced: false,
        message: "Auto-sync nxnative em cooldown.",
      };
    }

    const resolved = await NxPathsService.resolveNxnativePath();
    if (!resolved.isValid) {
      return {
        ok: false,
        synced: false,
        message: "Repositório nxnative não encontrado.",
      };
    }

    this.lastAutoSyncCheckAt = now;
    const info = await this.inspectNxnativeRepo(
      resolved.path,
      resolved.isValid,
      true
    );

    if (!info.isGitRepo || info.upstreamBehindCount <= 0) {
      return {
        ok: true,
        synced: false,
        message: "nxnative já está atualizado com upstream/main.",
      };
    }

    AppLogHub.info(
      "nxnative",
      `Detectados ${info.upstreamBehindCount} novo(s) commit(s) no upstream seedds/nxnative. Iniciando auto-sync...`
    );

    const syncRes = await this.syncUpstreamNxnative();
    if (!syncRes.ok) {
      await this.ensurePristineMainState(resolved.path);
      return {
        ok: false,
        synced: false,
        message: syncRes.message,
      };
    }

    return {
      ok: true,
      synced: true,
      message: syncRes.message,
    };
  }

  public static async syncUpstreamNx2Android(): Promise<{
    ok: boolean;
    message: string;
  }> {
    const nx2a = await NxPathsService.resolveNx2AndroidPath();
    const targetDir = nx2a.path;
    const isGit = fs.existsSync(path.join(targetDir, ".git"));

    AppLogHub.step(
      "nx2android",
      `Sincronizando upstream GitHub (shirai91/nx2android) em ${targetDir}...`
    );

    if (isGit) {
      const fetchRes = await runGit(
        [
          "fetch",
          "origin",
          "+refs/heads/main:refs/remotes/origin/main",
          "--force",
        ],
        targetDir,
        60000
      );
      if (!fetchRes.ok) {
        AppLogHub.error("nx2android", `Fetch falhou: ${fetchRes.stderr}`);
        return { ok: false, message: fetchRes.stderr };
      }
      const mergeRes = await runGit(
        ["merge", "--ff-only", "origin/main"],
        targetDir,
        60000
      );
      if (!mergeRes.ok) {
        AppLogHub.error("nx2android", `Merge falhou: ${mergeRes.stderr}`);
        return { ok: false, message: mergeRes.stderr };
      }
      const head = await runGit(
        ["rev-parse", "--short", "HEAD"],
        targetDir,
        5000
      );
      const msg = `nx2android sincronizado (${head.stdout || "main"}).`;
      AppLogHub.success("nx2android", msg);
      return { ok: true, message: msg };
    }

    if (!fs.existsSync(path.join(targetDir, "porter"))) {
      fs.mkdirSync(path.dirname(targetDir), { recursive: true });
      if (!fs.existsSync(targetDir)) {
        const cloneRes = await runGit(
          [
            "clone",
            "--depth",
            "1",
            "--branch",
            "main",
            NX2ANDROID_REPO_URL,
            targetDir,
          ],
          undefined,
          180000
        );
        if (cloneRes.ok) {
          const head = await runGit(
            ["rev-parse", "--short", "HEAD"],
            targetDir,
            5000
          );
          const msg = `nx2android clonado com sucesso (${head.stdout || "main"}).`;
          AppLogHub.success("nx2android", msg);
          return { ok: true, message: msg };
        }
      }
    }

    // Non-git tarball sync preserving toolchains/
    const remoteSha = await this.fetchNx2AndroidRemoteSha();
    const tempRoot = await NxPathsService.getTempDirectory();
    const tempDir = fs.mkdtempSync(path.join(tempRoot, "cerberus_nx2a_"));
    try {
      const tarPath = path.join(tempDir, "main.tar.gz");
      const extractDir = path.join(tempDir, "extracted");
      fs.mkdirSync(extractDir, { recursive: true });

      await execFileAsync(
        "/usr/bin/curl",
        [
          "-fsSL",
          "--connect-timeout",
          "10",
          "--max-time",
          "180",
          "-o",
          tarPath,
          NX2A_ARCHIVE_URL,
        ],
        { timeout: 190000 }
      );
      await execFileAsync("/usr/bin/tar", ["-xzf", tarPath, "-C", extractDir], {
        timeout: 60000,
      });

      const entries = fs.readdirSync(extractDir);
      const extractedRoot = entries
        .map((e) => path.join(extractDir, e))
        .find((p) => fs.existsSync(path.join(p, "porter")));
      if (!extractedRoot) {
        throw new Error(
          "Arquivo extraído do nx2android não contém pasta porter/"
        );
      }

      fs.mkdirSync(targetDir, { recursive: true });
      await execFileAsync(
        "/usr/bin/rsync",
        [
          "-a",
          "--delete",
          "--exclude",
          "toolchains",
          "--exclude",
          NX2A_SYNC_SHA_FILE,
          `${extractedRoot}/`,
          `${targetDir}/`,
        ],
        { timeout: 90000 }
      );

      if (remoteSha) {
        fs.writeFileSync(
          path.join(targetDir, NX2A_SYNC_SHA_FILE),
          `${remoteSha}\n`,
          "utf8"
        );
      }

      const shortSha = remoteSha ? remoteSha.slice(0, 7) : "main";
      const msg = `nx2android sincronizado via GitHub (${shortSha}).`;
      AppLogHub.success("nx2android", msg);
      return { ok: true, message: msg };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      AppLogHub.error("nx2android", `Falha ao sincronizar nx2android: ${msg}`);
      return { ok: false, message: msg };
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  public static async ensurePristineMainState(repoPath: string): Promise<boolean> {
    if (!fs.existsSync(path.join(repoPath, ".git"))) return true;
    try {
      const branchRes = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], repoPath, 5000);
      const currentBranch = branchRes.ok ? branchRes.stdout.trim() : "";
      if (currentBranch && currentBranch !== "main") {
        AppLogHub.warn(
          "nxnative",
          `Detectado branch de staging ou não-main ('${currentBranch}'). Restaurando repositório para 'main'...`
        );
        await runGit(["checkout", "-f", "main"], repoPath, 10000);
      }

      // Delete any leftover _staging_* branches
      const branchList = await runGit(["branch", "--list", "_staging_*"], repoPath, 5000);
      if (branchList.ok && branchList.stdout) {
        const branches = branchList.stdout
          .split("\n")
          .map((b) => b.replace("*", "").trim())
          .filter(Boolean);
        for (const b of branches) {
          await runGit(["branch", "-D", b], repoPath, 5000);
        }
      }

      // Revert dirty in-tree files if any
      await runGit(["checkout", "--", "."], repoPath, 5000);
      return true;
    } catch {
      return false;
    }
  }
}
