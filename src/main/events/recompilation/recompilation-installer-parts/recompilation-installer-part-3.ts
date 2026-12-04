import { spawn } from "node:child_process";
import path from "node:path";
import type { RecompilationActionResult, RecompilationRef } from "@types";
import { logger } from "@main/services";
import { parseRecompilationRef as parseRef } from "../recompilation-paths";
import { markRecompilationRomLaunched, prepareRecompilationRom, shouldHideRecompilationConsole } from "../recompilation-rom";
import { getRecompilationInstallState, refreshDeclaredEntry, loadSession, isExecutableInUse, sendPrepareProgress, launchesInProgress, installsInProgress } from "./recompilation-installer-part-1";
import { spawnPort } from "./recompilation-installer-part-2";

export const HIDE_CONSOLE_SCRIPT = [
  'Add-Type -TypeDefinition \'using System; using System.Text; using System.Runtime.InteropServices; public static class HydraPortConsole { delegate bool EnumProc(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l); [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c); public static int Hide(uint pid) { int hidden = 0; EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p != pid || !IsWindowVisible(h)) return true; var name = new StringBuilder(64); GetClassName(h, name, 64); if (name.ToString() == "ConsoleWindowClass") { ShowWindow(h, 0); hidden++; } return true; }, IntPtr.Zero); return hidden; } }\'',
  "$portId = [uint32][Console]::In.ReadLine()",
  "$deadline = (Get-Date).AddSeconds(20)",
  "while ((Get-Date) -lt $deadline) { if (-not (Get-Process -Id $portId -ErrorAction SilentlyContinue)) { break }; if ([HydraPortConsole]::Hide($portId) -gt 0) { $deadline = (Get-Date).AddSeconds(2) }; Start-Sleep -Milliseconds 50 }",
].join("; ");

export const startConsoleHider = () => {
  if (process.platform !== "win32") return null;
  const hider = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", HIDE_CONSOLE_SCRIPT],
    { stdio: ["pipe", "ignore", "ignore"], windowsHide: true }
  );
  hider.once("error", (error) =>
    logger.error("Failed to start the port console hider", error)
  );
  return hider;
};

export const launchRecompilation = async (
  ref: RecompilationRef
): Promise<RecompilationActionResult> => {
  const state = await getRecompilationInstallState(ref);
  if (!state?.installPath) return { ok: false, reason: "not_installed" };
  if (!state.executablePath) return { ok: false, reason: "no_executable" };

  const executablePath = await refreshDeclaredEntry(
    ref.slug,
    state.installPath,
    state.executablePath
  );
  const relative = path.relative(state.installPath, executablePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return { ok: false, reason: "no_executable" };
  }

  const {
    clearRecompilationCloudSaveGuard,
    isRecompilationRunning,
    prepareRecompilationCloudSave,
    startRecompilationSession,
  } = await loadSession();
  if (
    isRecompilationRunning(ref) ||
    (await isExecutableInUse(executablePath))
  ) {
    return { ok: false, reason: "already_running" };
  }
  const { isPs4PkgJobRunningFor } = await import("../../emulators/ps4-pkg-job");
  if (isPs4PkgJobRunningFor(ref.objectId)) {
    return { ok: false, reason: "pkg_job_running" };
  }

  let prepared = false;
  const launch = await prepareRecompilationRom(
    ref,
    state.installPath,
    (step) => {
      prepared = true;
      sendPrepareProgress({ slug: ref.slug, phase: "running", ...step });
    }
  );
  if (prepared) {
    sendPrepareProgress({
      slug: ref.slug,
      phase: launch.ok ? "done" : "error",
    });
  }
  if (!launch.ok) return { ok: false, reason: launch.reason };

  if (!(await prepareRecompilationCloudSave(ref))) {
    return { ok: false, reason: "cloud_save_conflict" };
  }

  const consoleHider = shouldHideRecompilationConsole(ref.slug)
    ? startConsoleHider()
    : null;
  const { applyPendingTrophyReset } = await import("../recompilation-trophy-watcher");
  await applyPendingTrophyReset(ref).catch((error) =>
    logger.error("Failed to apply a saved trophy reset", error)
  );

  const spawned = await spawnPort(executablePath, launch);
  if (spawned.ok && spawned.child.pid) {
    consoleHider?.stdin?.end(`${spawned.child.pid}\n`);
  } else {
    consoleHider?.kill();
  }
  if (!spawned.ok) {
    logger.error("Failed to launch recompilation", spawned.error);
    clearRecompilationCloudSaveGuard(ref);
    return { ok: false, reason: "launch_failed" };
  }

  void markRecompilationRomLaunched(state.installPath);
  void startRecompilationSession(ref, spawned.child);
  return { ok: true };
};

export const playRecompilation = async (
  rawRef: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRef(rawRef);
  if (!ref) return { ok: false, reason: "not_installed" };
  if (launchesInProgress.has(ref.slug)) return { ok: false, reason: "running" };
  if (installsInProgress.has(ref.slug)) {
    return { ok: false, reason: "already_installing" };
  }

  launchesInProgress.add(ref.slug);
  try {
    return await launchRecompilation(ref);
  } finally {
    launchesInProgress.delete(ref.slug);
  }
};

export const prepareRecompilation = async (
  rawRef: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRef(rawRef);
  if (!ref) return { ok: false, reason: "invalid_port" };
  if (launchesInProgress.has(ref.slug)) return { ok: false, reason: "running" };
  if (installsInProgress.has(ref.slug)) {
    return { ok: false, reason: "already_installing" };
  }

  const state = await getRecompilationInstallState(ref);
  if (!state?.installPath) return { ok: false, reason: "not_installed" };

  return runPreparation(ref, state.installPath);
};

export const runPreparation = async (
  ref: RecompilationRef,
  installPath: string
): Promise<RecompilationActionResult> => {
  launchesInProgress.add(ref.slug);
  sendPrepareProgress({ slug: ref.slug, phase: "running" });
  try {
    const result = await prepareRecompilationRom(ref, installPath, (step) =>
      sendPrepareProgress({ slug: ref.slug, phase: "running", ...step })
    );
    sendPrepareProgress({
      slug: ref.slug,
      phase: result.ok ? "done" : "error",
    });
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  } catch (error) {
    logger.error(`Failed to prepare recompilation ${ref.slug}`, error);
    sendPrepareProgress({ slug: ref.slug, phase: "error" });
    return { ok: false, reason: "rom_prepare_failed" };
  } finally {
    launchesInProgress.delete(ref.slug);
  }
};
