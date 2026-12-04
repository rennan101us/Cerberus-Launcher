import { app, BrowserWindow } from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { getGamesRunning } from "../process-watcher";
import { CloudStreamingManager } from "../cloud-streaming-manager";
import { gamesSublevel } from "@main/level";
import { NativeAddon } from "../native-addon";
import { launchedGamePids } from "../launched-game-pids";
import { logger } from "../logger";
import { miniPlayerOverlay } from "./mini-player-overlay";

let helper: ChildProcessWithoutNullStreams | undefined;
let returnFocus: { pid: number; window: BrowserWindow | null } | undefined;
let transitioning = false;
let lastToggle = 0;
let gameTarget: { id: string; pid: number } | undefined;
let checkingForegroundGame = false;
let gameHidden = false;
let soundwaveFocus: BrowserWindow | undefined;
let gameActionSequence = 0;
let pendingGameAction: { sequence: number; finish: (ok: boolean) => void } | undefined;

function localGamesRunning() {
  const cloudIds = new Set(CloudStreamingManager.getActiveSessions().map((game) => game.gameKey));
  return getGamesRunning().filter((game) => !cloudIds.has(game.id));
}

async function matchForegroundGame(pid: number) {
  const games = localGamesRunning();
  const directMatch = games.find((game) => launchedGamePids.get(game.id) === pid);
  if (directMatch) return { id: directMatch.id, pid };
  if (!games.length) return undefined;

  const processTree = (await NativeAddon.getSystemProcessMap())?.processTree;
  const processes = new Map(processTree?.map((entry) => [entry.pid, entry]));
  const ancestors = new Set<number>();
  let current = processes.get(pid);
  while (current && current.pid > 1 && !ancestors.has(current.pid)) {
    ancestors.add(current.pid);
    current = processes.get(current.parentPid ?? 0);
  }

  const ancestryMatch = games.find((game) => ancestors.has(launchedGamePids.get(game.id) ?? 0));
  if (ancestryMatch) return { id: ancestryMatch.id, pid };

  const foreground = processes.get(pid);
  const binaries = [foreground?.exe, foreground?.peExecutablePath].filter(Boolean);
  if (!binaries.length) return undefined;
  for (const { id } of games) {
    const game = await gamesSublevel.get(id);
    const paths = [game?.executablePath, ...(game?.trackingExecutablePaths ?? [])];
    if (paths.some((gamePath) => gamePath && binaries.some((binary) =>
      binary === gamePath || (gamePath.endsWith(".app") && binary?.startsWith(gamePath + "/Contents/"))
    ))) return { id, pid };
  }
  return undefined;
}

function changeGameVisibility(action: "hide" | "resume", pid: number): Promise<boolean> {
  const stdin = helper?.stdin;
  if (!stdin?.writable || pendingGameAction) return Promise.resolve(false);
  return new Promise((resolve) => {
    const sequence = ++gameActionSequence;
    const timer = setTimeout(() => finish(false), 1500);
    function finish(ok: boolean) {
      if (pendingGameAction?.sequence !== sequence) return;
      clearTimeout(timer);
      pendingGameAction = undefined;
      resolve(ok);
    }
    pendingGameAction = { sequence, finish };
    stdin.write(`${action} ${sequence} ${pid}\n`, (error) => { if (error) finish(false); });
  });
}

export async function toggleGameForeground(): Promise<void> {
  if (pendingGameAction) return;
  const games = localGamesRunning();
  if (gameTarget && !games.some((game) => game.id === gameTarget?.id)) {
    gameTarget = undefined;
    gameHidden = false;
  }
  if (!gameTarget && games.length === 1) {
    const { id } = games[0];
    const pid = launchedGamePids.get(id);
    if (pid) gameTarget = { id, pid };
  }
  if (!gameTarget) return;
  const { WindowManager } = await import("../window-manager");
  const launcher = WindowManager.bigPictureWindow;
  if ((!gameHidden && !launcher) ||
      !await changeGameVisibility(gameHidden ? "resume" : "hide", gameTarget.pid)) return;
  gameHidden = !gameHidden;
  returnFocus = undefined;
  if (gameHidden) {
    if (!launcher || launcher.isDestroyed()) return;
    if (launcher.isMinimized()) launcher.restore();
    launcher.show();
    app.focus({ steal: true });
    launcher.moveTop();
    launcher.focus();
    soundwaveFocus = undefined;
  } else {
    soundwaveFocus = undefined;
    await miniPlayerOverlay.setVisible(false);
  }
}

export async function toggleFocusedMiniPlayer(pid = process.pid): Promise<void> {
  if (transitioning || Date.now() - lastToggle < 450) return;
  transitioning = true;
  lastToggle = Date.now();
  try {
    if (returnFocus) {
      const previous = returnFocus;
      returnFocus = undefined;
      if (previous.window && !previous.window.isDestroyed()) previous.window.focus();
      else if (previous.pid !== process.pid) helper?.stdin.write(`${previous.pid}\n`);
      await miniPlayerOverlay.setVisible(false);
    } else {
      const previous = { pid, window: BrowserWindow.getFocusedWindow() };
      if (await miniPlayerOverlay.focusForController()) returnFocus = previous;
      else {
        const { SoundwaveWindowService } = await import("../agent/voice/soundwave-window-service");
        soundwaveFocus = SoundwaveWindowService.focusGameButton() ?? undefined;
      }
    }
  } finally {
    transitioning = false;
  }
}

export function startMiniPlayerController(): void {
  if (process.platform !== "darwin" || helper) return;
  const executable = app.isPackaged
    ? path.join(process.resourcesPath, "mini-player-controller")
    : path.join(app.getAppPath(), "node_modules/.cache/cerberus", `mini-player-controller-${process.arch}`);
  if (!existsSync(executable)) return;
  const child = spawn(executable, [], { stdio: ["pipe", "pipe", "pipe"] });
  helper = child;
  const warn = (error: Error) => logger.warn("[MiniPlayerController]", error.message);
  child.on("error", warn);
  child.stdin.on("error", warn);
  child.stderr.resume();
  child.once("exit", () => { if (helper === child) helper = undefined; });
  app.once("will-quit", () => child.kill());
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [event, rawPid, key] = line.split(" ");
    const pid = Number(rawPid);
    if (event === "game-action") {
      const pending = pendingGameAction;
      if (pending && pending.sequence === pid) pending.finish(key === "ok");
      return;
    }
    if (!Number.isInteger(pid) || pid <= 0) return;
    if (soundwaveFocus && (soundwaveFocus.isDestroyed() || !soundwaveFocus.isFocused())) {
      soundwaveFocus = undefined;
    }
    if (pid === process.pid && soundwaveFocus) {
      if (event === "key" && key === "Return") void toggleGameForeground().catch(warn);
      else if (event === "chord" || (event === "key" && key === "Escape")) {
        soundwaveFocus = undefined;
        if (gameTarget && !gameHidden) helper?.stdin.write(`${gameTarget.pid}\n`);
        else void import("../window-manager").then(({ WindowManager }) => {
          WindowManager.bigPictureWindow?.focus();
        }).catch(warn);
      }
      return;
    }
    if (returnFocus && !miniPlayerOverlay.hasControllerFocus()) returnFocus = undefined;
    if (event === "key" && returnFocus && pid === process.pid) {
      void miniPlayerOverlay.handleControllerKey(key).then(async (handled) => {
        if (key === "Escape" && !handled) await toggleFocusedMiniPlayer();
      }).catch(warn);
      return;
    }
    if (event !== "chord") return;
    if (returnFocus) {
      void toggleFocusedMiniPlayer().catch(warn);
      return;
    }
    if (pid === process.pid || checkingForegroundGame) return;
    checkingForegroundGame = true;
    void matchForegroundGame(pid).then(async (target) => {
      if (!target) return;
      gameTarget = target;
      gameHidden = false;
      await toggleFocusedMiniPlayer(pid);
    }).catch(warn).finally(() => { checkingForegroundGame = false; });
  });
}
