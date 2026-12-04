import i18next from "i18next";
import type { Download, DownloadProgress, Game } from "@types";
import { WindowManager } from "../../window-manager";
import { createDownloadMilestones } from "./agent-download-announcements";

const milestones = createDownloadMilestones();
const keyFor = ({ shop, objectId, timestamp }: Download) => `${shop}:${objectId}:${timestamp}`;

export function announceDownloadProgress(status: DownloadProgress, game: Game): void {
  if (status.isDownloadingMetadata || status.isCheckingFiles || status.isReconnecting) return;
  const key = keyFor(status.download);
  const update = milestones.progress(key, status.progress, status.timeRemaining);
  if (!update) return;
  const english = i18next.language?.startsWith("en");
  const { percent, etaMinutes } = update;
  const duration = etaMinutes === 1 ? (english ? "minute" : "minuto") : (english ? "minutes" : "minutos");
  const eta = etaMinutes ? english
    ? ` About ${etaMinutes} ${duration} remaining.`
    : ` Previsão de ${etaMinutes} ${duration} para terminar.` : "";
  const text = english
    ? `Download of ${game.title}: ${percent}% complete.${eta}`
    : `Download de ${game.title}: ${percent}% concluído.${eta}`;
  WindowManager.sendToAppWindows("agent:proactive-speech", { id: `${key}:progress:${percent}`, text });
}

export function announceDownloadComplete(download: Download, game: Game): void {
  const key = keyFor(download);
  if (!milestones.complete(key)) return;
  const text = i18next.language?.startsWith("en")
    ? `Download complete: ${game.title}.`
    : `Download concluído: ${game.title}.`;
  WindowManager.sendToAppWindows("agent:proactive-speech", { id: `${key}:complete`, text });
}
