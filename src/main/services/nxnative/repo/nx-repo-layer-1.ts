import fs from "node:fs";
import path from "node:path";
import type { NxRepoInfo, NxReposStatus } from "@types";
import { NX2ANDROID_REPO_URL, NXNATIVE_UPSTREAM_REPO_URL, NxPathsService } from "../nx-paths";
import { NX2A_SYNC_SHA_FILE, runGit } from "./nx-repo-shared";

export class NxRepoServiceLayer1 {
  protected static async inspectNxnativeRepo(
    repoPath: string,
    isValid: boolean,
    fetchRemote: boolean
  ): Promise<NxRepoInfo> {
    const isGitRepo = fs.existsSync(path.join(repoPath, ".git"));
    if (!isValid || !isGitRepo) {
      return {
        path: repoPath,
        isValid,
        localCommit: "",
        remoteCommit: "",
        upstreamBehindCount: 0,
        isGitRepo,
      };
    }

    const headRes = await runGit(
      ["rev-parse", "--short", "HEAD"],
      repoPath,
      5000
    );
    const localCommit = headRes.ok ? headRes.stdout : "";

    // Ensure upstream remote points to seedds/nxnative
    const upUrl = await runGit(
      ["remote", "get-url", "upstream"],
      repoPath,
      5000
    );
    if (!upUrl.ok) {
      await runGit(
        ["remote", "add", "upstream", NXNATIVE_UPSTREAM_REPO_URL],
        repoPath,
        5000
      );
    }

    if (fetchRemote) {
      await runGit(
        [
          "fetch",
          "--quiet",
          "upstream",
          "+refs/heads/main:refs/remotes/upstream/main",
          "--force",
        ],
        repoPath,
        30000
      );
    }

    const remoteRes = await runGit(
      ["rev-parse", "--short", "upstream/main"],
      repoPath,
      5000
    );
    const remoteCommit = remoteRes.ok ? remoteRes.stdout : "";

    let upstreamBehindCount = 0;
    if (remoteRes.ok) {
      const countRes = await runGit(
        ["rev-list", "--count", "HEAD..upstream/main"],
        repoPath,
        5000
      );
      if (countRes.ok) {
        upstreamBehindCount = Number.parseInt(countRes.stdout, 10) || 0;
      }
    }

    return {
      path: repoPath,
      isValid,
      localCommit,
      remoteCommit,
      upstreamBehindCount,
      isGitRepo,
    };
  }

  protected static async fetchNx2AndroidRemoteSha(): Promise<string | null> {
    const ls = await runGit(
      ["ls-remote", NX2ANDROID_REPO_URL, "refs/heads/main"],
      undefined,
      15000
    );
    if (ls.ok && ls.stdout) {
      const tok = ls.stdout.split(/\s+/)[0];
      if (tok && tok.length >= 7) return tok;
    }
    try {
      const resp = await fetch(
        "https://api.github.com/repos/shirai91/nx2android/commits/main",
        {
          headers: {
            Accept: "application/vnd.github.sha",
            "User-Agent": "CerberusLauncher",
          },
        }
      );
      if (resp.ok) {
        const txt = (await resp.text()).trim();
        if (txt.length >= 7) return txt;
      }
    } catch {
      // ignore
    }
    return null;
  }

  protected static async inspectNx2AndroidRepo(
    repoPath: string,
    isValid: boolean,
    fetchRemote: boolean
  ): Promise<NxRepoInfo> {
    const isGitRepo = fs.existsSync(path.join(repoPath, ".git"));
    let localCommit = "";
    let remoteCommit = "";
    let upstreamBehindCount = 0;

    if (isValid && isGitRepo) {
      const headRes = await runGit(
        ["rev-parse", "--short", "HEAD"],
        repoPath,
        5000
      );
      localCommit = headRes.ok ? headRes.stdout : "";

      if (fetchRemote) {
        await runGit(
          [
            "fetch",
            "--quiet",
            "origin",
            "+refs/heads/main:refs/remotes/origin/main",
            "--force",
          ],
          repoPath,
          30000
        );
      }

      const remRes = await runGit(
        ["rev-parse", "--short", "origin/main"],
        repoPath,
        5000
      );
      remoteCommit = remRes.ok ? remRes.stdout : "";
      if (remRes.ok) {
        const cntRes = await runGit(
          ["rev-list", "--count", "HEAD..origin/main"],
          repoPath,
          5000
        );
        upstreamBehindCount = cntRes.ok
          ? Number.parseInt(cntRes.stdout, 10) || 0
          : 0;
      }
    } else if (isValid) {
      const shaFile = path.join(repoPath, NX2A_SYNC_SHA_FILE);
      if (fs.existsSync(shaFile)) {
        localCommit = fs.readFileSync(shaFile, "utf8").trim().slice(0, 7);
      }
      if (fetchRemote) {
        const remoteFull = await this.fetchNx2AndroidRemoteSha();
        if (remoteFull) {
          remoteCommit = remoteFull.slice(0, 7);
          if (
            localCommit &&
            localCommit.toLowerCase() !== remoteCommit.toLowerCase()
          ) {
            upstreamBehindCount = 1;
          }
        }
      }
    }

    return {
      path: repoPath,
      isValid,
      localCommit,
      remoteCommit,
      upstreamBehindCount,
      isGitRepo,
    };
  }

  public static async getStatus(fetchRemote = false): Promise<NxReposStatus> {
    const [nxResolved, nx2aResolved] = await Promise.all([
      NxPathsService.resolveNxnativePath(),
      NxPathsService.resolveNx2AndroidPath(),
    ]);

    const [nxnative, nx2android] = await Promise.all([
      this.inspectNxnativeRepo(
        nxResolved.path,
        nxResolved.isValid,
        fetchRemote
      ),
      this.inspectNx2AndroidRepo(
        nx2aResolved.path,
        nx2aResolved.isValid,
        fetchRemote
      ),
    ]);

    return { nxnative, nx2android };
  }
}
