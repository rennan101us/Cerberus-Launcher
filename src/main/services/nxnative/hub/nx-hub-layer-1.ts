import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { NxHubRegisteredGame, NxHubStatus, NxIosDevice, NxSigningTeam } from "@types";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "../nx-paths";
import type { ShellLibraryState } from "./nx-hub-shared";

export class NxHubServiceLayer1 {
  protected static iosInfoCache: {
    at: number;
    value: { devices: NxIosDevice[]; teams: NxSigningTeam[] };
  } | null = null;

  public static getDefaultHubBundleId(): string {
    const rawUser = os.userInfo().username || "developer";
    const cleanUser =
      rawUser.toLowerCase().replace(/[^a-z0-9]/g, "") || "developer";
    return `com.${cleanUser}.nxnative.hub`;
  }

  public static ensureBridgingHeaderPatched(nxnativeDir: string): void {
    const bridgingHeader = path.join(
      nxnativeDir,
      "dm",
      "ios",
      "Shell",
      "Shell-Bridging-Header.h"
    );
    if (!fs.existsSync(bridgingHeader)) return;
    try {
      const content = fs.readFileSync(bridgingHeader, "utf8");
      if (!content.includes("front_screen_max_fps")) {
        fs.appendFileSync(
          bridgingHeader,
          "\nint front_screen_max_fps(void);   // front.h, front_ios.m: screen rate for LauncherSettings.swift\n",
          "utf8"
        );
        AppLogHub.info(
          "build",
          "[NxN Hub] Shell-Bridging-Header.h atualizado com declaração de front_screen_max_fps."
        );
      }
    } catch {
      // non-fatal
    }
  }

  public static async getHubDirectories(): Promise<{
    hubRoot: string;
    frameworksDir: string;
    projectDir: string;
    derivedDataDir: string;
    shellJsonPath: string;
  }> {
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const hubRoot = path.join(appSupport, "MobileHub");
    return {
      hubRoot,
      frameworksDir: path.join(hubRoot, "Frameworks"),
      projectDir: path.join(hubRoot, "project"),
      derivedDataDir: path.join(hubRoot, "dd"),
      shellJsonPath: path.join(hubRoot, "shell.json"),
    };
  }

  public static async saveShellLibrary(
    state: ShellLibraryState
  ): Promise<void> {
    const { hubRoot, shellJsonPath } = await this.getHubDirectories();
    await fsp.mkdir(hubRoot, { recursive: true });
    await fsp.writeFile(shellJsonPath, JSON.stringify(state, null, 2), "utf8");
  }

  public static async loadShellLibrary(): Promise<ShellLibraryState> {
    const { frameworksDir, shellJsonPath } = await this.getHubDirectories();
    const defaultBundleId = this.getDefaultHubBundleId();

    if (!fs.existsSync(shellJsonPath)) {
      return { bundleID: defaultBundleId, team: "", games: [] };
    }

    try {
      const raw = JSON.parse(
        await fsp.readFile(shellJsonPath, "utf8")
      ) as Partial<ShellLibraryState>;
      let bundleID = raw.bundleID?.trim() || defaultBundleId;
      if (bundleID === "org.nxnative.shell") {
        bundleID = defaultBundleId;
      }
      const team = raw.team?.trim() || "";
      const games: NxHubRegisteredGame[] = [];
      let mutated = false;

      for (const entry of Array.isArray(raw.games) ? raw.games : []) {
        if (!entry?.titleID || !entry?.framework) continue;
        const fwName = path.basename(entry.framework);
        const expectedFw = path.join(frameworksDir, fwName);
        let fwPath = entry.framework;
        if (fwPath !== expectedFw && fs.existsSync(expectedFw)) {
          fwPath = expectedFw;
          mutated = true;
        }
        if (fs.existsSync(fwPath)) {
          games.push({
            titleID: entry.titleID.toUpperCase(),
            name: entry.name || entry.titleID,
            framework: fwPath,
          });
        } else {
          mutated = true;
        }
      }

      const state: ShellLibraryState = { bundleID, team, games };
      if (mutated) {
        await this.saveShellLibrary(state);
      }
      return state;
    } catch {
      return { bundleID: defaultBundleId, team: "", games: [] };
    }
  }

  public static async registerGameInHub(
    titleId: string,
    name: string,
    frameworkPath: string,
    teamId?: string | null
  ): Promise<ShellLibraryState> {
    const state = await this.loadShellLibrary();
    const cleanId = titleId.trim().toUpperCase();
    const entry: NxHubRegisteredGame = {
      titleID: cleanId,
      name: name.trim() || cleanId,
      framework: frameworkPath,
    };

    const idx = state.games.findIndex((g) => g.titleID === cleanId);
    if (idx >= 0) {
      state.games[idx] = entry;
    } else {
      state.games.push(entry);
    }
    if (teamId?.trim()) {
      state.team = teamId.trim();
    }
    await this.saveShellLibrary(state);
    return state;
  }

  public static async getHubStatus(): Promise<NxHubStatus> {
    const state = await this.loadShellLibrary();
    return {
      bundleId: state.bundleID,
      teamId: state.team,
      games: state.games,
    };
  }

  protected static async resolveBundledOrSystemTool(
    toolName: string
  ): Promise<string | null> {
    const nxRepo = await NxPathsService.resolveNxnativePath();
    const candidates = [
      `/opt/homebrew/bin/${toolName}`,
      `/usr/local/bin/${toolName}`,
      nxRepo.isValid
        ? path.join(nxRepo.path, "gui", "Resources", "tools", "bin", toolName)
        : "",
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) {
        return c;
      }
    }
    return null;
  }
}
