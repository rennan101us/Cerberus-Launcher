import { randomUUID } from "node:crypto";
import { agentTasksSublevel, downloadsSublevel, levelKeys } from "@main/level";
import type { Download, PrepareGameTaskAction, PrepareGameTaskView } from "@types";
import { DownloadOrchestrator } from "../../download-orchestrator";
import { hasTrackedGamesRunning, onTrackedGamesRunningChange } from "../../game-running-state";
import { observePreparationDownloads } from "./download-change";
import { logger } from "../../logger";
import { MacNativeCatalogueService } from "../../mac-native/mac-native-catalogue-service";
import { WindowManager } from "../../window-manager";
import { matchGameTitles } from "./prepare-game-intent";
import {
  directMacSource, extractPortableGame, installedChoices, playPreparedGame, sourceFingerprint, verifyGame,
} from "./prepare-game-launcher";
import { isActivePreparation, preparationView, type PrepareGameTask } from "./prepare-game-task";

const APPROVAL_TTL_MS = 10 * 60 * 1000;
const active = new Map<string, PrepareGameTask>();
const extracting = new Set<string>();
let actionTail: Promise<unknown> = Promise.resolve();
let queued = false;

function serial<T>(action: () => Promise<T>): Promise<T> {
  const result = actionTail.then(action);
  actionTail = result.catch(() => undefined);
  return result;
}

async function save(task: PrepareGameTask, patch: Partial<PrepareGameTask>) {
  const next = { ...task, ...patch, revision: task.revision + 1, updatedAt: Date.now() };
  await agentTasksSublevel.put(task.id, next);
  if (isActivePreparation(next)) active.set(task.id, next);
  else active.delete(task.id);
  const view = preparationView(next);
  WindowManager.sendToAppWindows("agent:prepare-task-updated", view);
  return next;
}

async function select(task: PrepareGameTask, id: string) {
  const choice = task.choices?.find((option) => option.id === id);
  if (!choice) throw new Error("Invalid game selection");

  if (choice.installed) {
    const selected = await save(task, { gameKey: id, title: choice.title, state: "verifying", choices: undefined });
    return save(selected, await verifyGame(selected, false)
      ? { state: "ready" }
      : { state: "needs_action", reason: "library" });
  }

  const gameKey = levelKeys.game("mac_native", id);
  const { options } = await MacNativeCatalogueService.resolveDownloadOptions(id);
  const sources = options.filter(directMacSource).slice(0, 12).map((source) => ({
    id: sourceFingerprint(source),
    label: [source.sourceLabel, source.hoster].filter(Boolean).join(" · "),
    size: source.fileSize,
  }));
  return save(task, {
    gameKey, objectId: id, title: choice.title, choices: undefined, sources,
    approvalId: sources.length ? randomUUID() : undefined,
    approvedAt: Date.now(),
    state: sources.length ? "awaiting_confirmation" : "needs_action",
    reason: sources.length ? undefined : "manual",
  });
}

async function prepare(title: string, previousTaskId?: string) {
  if (!title.trim() || title.length > 160) throw new Error("Invalid game title");
  const task: PrepareGameTask = {
    id: randomUUID(), version: 1, revision: 0, updatedAt: Date.now(),
    title, previousTaskId, state: "awaiting_choice",
  };
  const installed = await installedChoices(title);
  const choices = installed.length ? installed : matchGameTitles(
    await MacNativeCatalogueService.searchLive(title), title
  ).map((item) => ({ id: item.objectId, title: item.title, detail: item.version || "macOS", installed: false }));
  if (!choices.length) return save(task, { state: "needs_action", reason: "no_match" });
  if (choices.length === 1) return select({ ...task, choices }, choices[0].id);
  return save(task, { choices });
}

export const prepareGame = (title: string) => serial(() => prepare(title));

function belongs(task: PrepareGameTask, download?: Download) {
  return Boolean(download && (task.ownsDownload
    ? download.agentPreparationId === task.id
    : download.timestamp === task.downloadTimestamp));
}

async function confirm(task: PrepareGameTask, sourceId: string, approvalId: string) {
  if (task.state !== "awaiting_confirmation") return task;
  const { gameKey, objectId } = task;
  if (!gameKey || !objectId || task.approvalId !== approvalId ||
      !task.sources?.some((source) => source.id === sourceId)) throw new Error("Invalid approval");
  if (Date.now() - (task.approvedAt ?? 0) > APPROVAL_TTL_MS) {
    return save(task, { state: "needs_action", reason: "source_changed" });
  }
  const other = [...active.values()].find((item) => item.gameKey === gameKey);
  if (other) return save(task, { state: "cancelled", sources: undefined, approvalId: undefined });

  const { options } = await MacNativeCatalogueService.resolveDownloadOptions(objectId, undefined, true);
  const option = options.find((source) => directMacSource(source) && sourceFingerprint(source) === sourceId);
  if (!option) return save(task, { state: "needs_action", reason: "source_changed" });

  const existing = await downloadsSublevel.get(gameKey);
  if (existing && (existing.status === "active" || existing.queued || existing.extracting)) {
    const following = await save(task, {
      state: "downloading", ownsDownload: false, downloadTimestamp: existing.timestamp, sourceId,
    });
    requestPreparationReconciliation();
    return following;
  }

  const starting = await save(task, { state: "enqueueing", sourceId, ownsDownload: true });
  try {
    const result = await MacNativeCatalogueService.startDownload({
      objectId, title: task.title, option, agentPreparationId: starting.id,
    });
    if (!result.ok) return save(starting, {
      state: result.fallbackBrowser ? "needs_action" : "failed",
      reason: result.fallbackBrowser ? "manual" : "download",
    });
    const started = await save(starting, { state: "downloading", downloadTimestamp: result.timestamp });
    requestPreparationReconciliation();
    return started;
  } catch (error) {
    logger.warn("[Cerberus] Failed to queue game preparation", error);
    return save(starting, { state: "failed", reason: "download" });
  }
}

async function finishExtraction(task: PrepareGameTask, outcome: "extracted" | "manual" | "failed") {
  if (outcome !== "extracted") {
    return save(task, { state: outcome === "manual" ? "needs_action" : "failed",
      reason: outcome === "manual" ? "manual" : "extraction" });
  }
  const checking = await save(task, { state: "verifying" });
  return save(checking, await verifyGame(checking, true)
    ? { state: "ready" } : { state: "needs_action", reason: "manual" });
}

async function startPreparation(task: PrepareGameTask, download: Download, force = false) {
  if (!task.ownsDownload) {
    if (download.extracting) return task;
    return save(task, await verifyGame(task, false)
      ? { state: "ready" } : { state: "needs_action", reason: "manual" });
  }
  if (extracting.size || download.extracting || (!force && hasTrackedGamesRunning())) {
    return task.state === "waiting_for_game_exit" ? task : save(task, { state: "waiting_for_game_exit" });
  }
  const preparing = await save(task, { state: "preparing" });
  extracting.add(task.id);
  void extractPortableGame(task.gameKey!, download).then(
    (outcome) => serial(() => finishExtraction(preparing, outcome)),
    (error) => {
      logger.warn("[Cerberus] Failed to prepare game package", error);
      return serial(() => finishExtraction(preparing, "failed"));
    }
  ).catch((error) => logger.error("[Cerberus] Failed to finish game preparation", error))
    .finally(() => {
      extracting.delete(task.id);
      requestPreparationReconciliation();
    });
  return preparing;
}

async function reconcile(task: PrepareGameTask, restoring = false) {
  if (extracting.has(task.id)) return task;
  const download = task.gameKey ? await downloadsSublevel.get(task.gameKey) : undefined;

  if (task.state === "verifying") {
    const ready = await verifyGame(task, Boolean(task.ownsDownload));
    return save(task, ready ? { state: "ready" } : { state: "needs_action", reason: "manual" });
  }
  if (task.state === "preparing") {
    // A crash can leave partial files. Verify a finished bundle only after extraction cleared.
    const ready = !download?.extracting && Boolean(download?.sourceArchiveName) && await verifyGame(task, true);
    if (restoring && download?.extracting && belongs(task, download)) {
      await downloadsSublevel.put(task.gameKey!, { ...download, extracting: false });
    }
    return save(task, ready ? { state: "ready" } : { state: "needs_action", reason: "interrupted" });
  }
  if (!download || !belongs(task, download)) {
    return save(task, { state: "needs_action", reason: "interrupted" });
  }
  if (download.status === "error") return save(task, { state: "failed", reason: "download" });
  if (download.status === "removed") return save(task, { state: "cancelled" });
  if (task.state === "enqueueing") {
    task = await save(task, { state: "downloading", downloadTimestamp: download.timestamp });
  }
  if (download.status === "complete" || download.status === "seeding") {
    return startPreparation(task, download);
  }
  return task;
}

export function requestPreparationReconciliation() {
  if (queued || !active.size) return;
  queued = true;
  void serial(async () => {
    queued = false;
    for (const task of active.values()) {
      try {
        await reconcile(task);
      } catch (error) {
        logger.error("[Cerberus] Failed to reconcile preparation", error);
      }
    }
  });
}

export const restoreActivePreparations = () => serial(async () => {
  for await (const [, task] of agentTasksSublevel.iterator()) {
    if (task.version === 1 && isActivePreparation(task)) active.set(task.id, task);
  }
  for (const task of active.values()) await reconcile(task, true);
});

export async function listPreparations(): Promise<PrepareGameTaskView[]> {
  const recent: PrepareGameTask[] = [];
  const current: PrepareGameTask[] = [];
  for await (const [, task] of agentTasksSublevel.iterator()) {
    if (task.version !== 1) continue;
    if (isActivePreparation(task) || task.state === "awaiting_choice" || task.state === "awaiting_confirmation") {
      current.push(task);
    } else {
      recent.push(task);
      recent.sort((a, b) => b.updatedAt - a.updatedAt);
      if (recent.length > 12) recent.pop();
    }
  }
  return [...current, ...recent].sort((a, b) => b.updatedAt - a.updatedAt).map(preparationView);
}

export const actOnPreparation = (action: PrepareGameTaskAction) => serial(async () => {
  const task = await agentTasksSublevel.get(action.taskId);
  if (!task || task.version !== 1) throw new Error("Unknown preparation");

  switch (action.type) {
    case "select":
      return task.state === "awaiting_choice" ? select(task, action.gameId) : task;
    case "confirm":
      return confirm(task, action.sourceId, action.approvalId);
    case "continue": {
      if (task.state !== "waiting_for_game_exit" || !task.gameKey) return task;
      const download = await downloadsSublevel.get(task.gameKey);
      if (!download || !belongs(task, download)) return reconcile(task);
      if (download.status !== "complete") return task;
      return startPreparation(task, download, true);
    }
    case "cancel": {
      if (["ready", "failed", "cancelled", "preparing", "verifying"].includes(task.state)) return task;
      const download = task.gameKey ? await downloadsSublevel.get(task.gameKey) : undefined;
      if (task.ownsDownload && download && belongs(task, download) && !download.extracting &&
          (download.status === "active" || download.status === "paused" || download.queued)) {
        await DownloadOrchestrator.cancelDownloadById(download.shop, download.objectId, download.timestamp);
      }
      return save(task, { state: "cancelled" });
    }
    case "retry":
      return ["failed", "cancelled", "needs_action"].includes(task.state) ? prepare(task.title, task.id) : task;
    case "play":
      if (task.state !== "ready") return task;
      await playPreparedGame(task);
      return task;
    case "library": {
      if (task.gameKey) {
        const separator = task.gameKey.indexOf(":");
        const shop = task.gameKey.slice(0, separator);
        const objectId = task.gameKey.slice(separator + 1);
        WindowManager.focusMainWindowAndNavigate(`/game/${shop}/${encodeURIComponent(objectId)}`);
      }
      return task;
    }
    case "downloads":
      WindowManager.focusMainWindowAndNavigate("/downloads");
      return task;
  }
});

let initialization: Promise<void> | undefined;
export function initializePreparations() {
  if (!initialization) {
    observePreparationDownloads(requestPreparationReconciliation);
    onTrackedGamesRunningChange(requestPreparationReconciliation);
    initialization = restoreActivePreparations();
  }
  return initialization;
}
