import fs from "node:fs";
import path from "node:path";
import type { NxBuildEstimate, NxBuildJobEvent, NxIosDevice, NxSigningTeam } from "@types";
import { WindowManager } from "@main/services/window-manager";
import { NxPathsService } from "../nx-paths";
import { NxHubService } from "../nx-hub-service";
import { sanitizeOutputAppName } from "../nx-build-helpers";
import { NxBuildServiceLayer1 } from "./nx-build-layer-1";
import { KNOWN_SHADER_COUNTS } from "./nx-build-shared";

export class NxBuildServiceLayer2 extends NxBuildServiceLayer1 {
  public static async estimateBuild(params: {
    titleId?: string | null;
    gameName: string;
    totalSizeBytes: number;
    gameDirectory: string;
    isSwitch2: boolean;
  }): Promise<NxBuildEstimate> {
    const cacheKey = `${params.titleId || ""}|${params.totalSizeBytes}|${params.gameDirectory}|${params.isSwitch2}`;
    const cached = this.estimateCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 30_000) {
      return cached.value;
    }

    const hw = NxPathsService.getHardwareInfo();
    const nxRepo = await NxPathsService.resolveNxnativePath();
    const stagingDir = await NxPathsService.getStagingDirectory();

    const tid = params.titleId?.toUpperCase() || null;

    // 1. Check shader cache (both sanitized per-game staging and flat/gameDirectory)
    const safeGameName = sanitizeOutputAppName(params.gameName);
    let isCached = false;
    const candidateBuildDirs: string[] = [];
    const roots = [
      path.join(stagingDir, safeGameName),
      stagingDir,
      params.gameDirectory,
    ].filter(Boolean);
    for (const root of roots) {
      if (tid) {
        candidateBuildDirs.push(path.join(root, `${tid}_build`));
        candidateBuildDirs.push(path.join(root, `${tid.toLowerCase()}_build`));
      }
      candidateBuildDirs.push(root);
    }
    for (const dir of candidateBuildDirs) {
      const cacheDir = path.join(dir, "shader", "cache");
      if (!fs.existsSync(cacheDir)) continue;
      try {
        const subs = fs.readdirSync(cacheDir).filter((s) => s.startsWith("b-"));
        for (const sub of subs) {
          const files = fs.readdirSync(path.join(cacheDir, sub));
          const metallibs = files.filter((f) => f.endsWith(".metallib")).length;
          if (metallibs >= 50) {
            isCached = true;
            break;
          }
        }
      } catch {
        // ignore
      }
      if (isCached) break;
    }

    // 2. Shader count
    let shaderCount = 0;
    if (tid && KNOWN_SHADER_COUNTS[tid]) {
      shaderCount = KNOWN_SHADER_COUNTS[tid];
    } else if (tid && nxRepo.isValid) {
      const mapPath = path.join(
        nxRepo.path,
        "dm",
        "games",
        tid,
        "shader_map.tsv"
      );
      if (fs.existsSync(mapPath)) {
        const lines = fs
          .readFileSync(mapPath, "utf8")
          .split(/\r?\n/)
          .filter((l) => l.length > 0 && !l.startsWith("#"));
        shaderCount = lines.length;
      }
    }

    if (shaderCount === 0) {
      const gb = Math.max(1, params.totalSizeBytes / (1024 * 1024 * 1024));
      shaderCount = params.isSwitch2
        ? Math.max(3000, Math.round(gb * 1600))
        : Math.max(1200, Math.min(25000, Math.round(gb * 550)));
    }

    if (isCached) {
      const res: NxBuildEstimate = {
        formattedRange: "30s – 1 min",
        isCached: true,
        shaderCount,
        speedCategory: "cached",
        chipName: hw.chipName,
        coreCount: hw.coreCount,
        explanation:
          "Cache pré-compilado detectado! Criação de aplicativo quase instantânea.",
      };
      this.estimateCache.set(cacheKey, { at: Date.now(), value: res });
      return res;
    }

    const upperChip = hw.chipName.toUpperCase();
    const chipMult = upperChip.includes("M4")
      ? 1.65
      : upperChip.includes("M3")
        ? 1.4
        : upperChip.includes("M2")
          ? 1.2
          : upperChip.includes("M1")
            ? 1.0
            : 1.1;

    const effectiveRate = 90 * (hw.coreCount / 8) * chipMult;
    const compileMin = shaderCount / Math.max(effectiveRate, 40);
    const extractMin = (params.totalSizeBytes / (1024 * 1024 * 1024)) * 0.12;
    const totalMin = compileMin + extractMin + 0.6;
    const minMinutes = Math.max(1, Math.floor(totalMin * 0.85));
    const maxMinutes = Math.max(minMinutes + 1, Math.ceil(totalMin * 1.2));

    let formattedRange: string;
    let speedCategory: NxBuildEstimate["speedCategory"];
    if (maxMinutes < 5) {
      formattedRange = "~2 – 5 min";
      speedCategory = "fast";
    } else if (maxMinutes <= 20) {
      formattedRange = `~${minMinutes} – ${maxMinutes} min`;
      speedCategory = "moderate";
    } else if (maxMinutes <= 60) {
      formattedRange = `~${minMinutes} – ${maxMinutes} min`;
      speedCategory = "heavy";
    } else {
      const minH = Math.floor(minMinutes / 60);
      const minR = minMinutes % 60;
      const maxH = Math.floor(maxMinutes / 60);
      const maxR = maxMinutes % 60;
      formattedRange = `~${minH}h${minR ? ` ${minR}m` : ""} – ${maxH}h${maxR ? ` ${maxR}m` : ""}`;
      speedCategory = "veryHeavy";
    }

    const res: NxBuildEstimate = {
      formattedRange,
      isCached: false,
      shaderCount,
      speedCategory,
      chipName: hw.chipName,
      coreCount: hw.coreCount,
      explanation: `Estimativa baseada em ${shaderCount.toLocaleString("pt-BR")} shaders compilados via LLVM Metal no seu ${hw.chipName}.`,
    };
    this.estimateCache.set(cacheKey, { at: Date.now(), value: res });
    return res;
  }

  public static async listIosDevicesAndTeams(force = false): Promise<{
    devices: NxIosDevice[];
    teams: NxSigningTeam[];
  }> {
    return NxHubService.listIosDevicesAndTeams(force);
  }

  protected static emitEvent(ev: NxBuildJobEvent): void {
    this.activeJob =
      ev.phase === "done" || ev.phase === "error" || ev.phase === "cancelled"
        ? null
        : ev;
    try {
      WindowManager.sendToAppWindows("on-nx-build-progress", ev);
    } catch {
      // ignore
    }
  }
}
