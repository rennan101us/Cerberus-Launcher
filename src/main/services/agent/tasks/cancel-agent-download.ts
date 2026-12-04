import type { Download } from "@types";
import { downloadsSublevel, levelKeys } from "@main/level";
import { DownloadOrchestrator } from "../../download-orchestrator";
import { normalizeGameTitle } from "./prepare-game-intent";

type AgentDownload = Pick<Download, "shop" | "objectId" | "timestamp"> & { title: string };
const downloads = new Map<string, AgentDownload>();

export function trackAgentDownload(download: Download, title: string) {
  const { shop, objectId, timestamp } = download;
  const key = levelKeys.game(shop, objectId);
  downloads.delete(key);
  downloads.set(key, { shop, objectId, timestamp, title });
  if (downloads.size > 64) downloads.delete(downloads.keys().next().value!);
}

export async function cancelAgentDownload(title: string): Promise<"cancelled" | "ambiguous" | "missing"> {
  const tracked = [...downloads.entries()];
  const current = await Promise.all(tracked.map(([key]) => downloadsSublevel.get(key)));
  const query = normalizeGameTitle(title);
  const matches = tracked.filter(([key, entry], index) => {
    const stored = current[index];
    if (!stored || stored.timestamp !== entry.timestamp || stored.extracting ||
        !(stored.queued || stored.awaitingDebrid || stored.status === "active" || stored.status === "paused")) {
      if (downloads.get(key) === entry) downloads.delete(key);
      return false;
    }
    return !query || normalizeGameTitle(entry.title).includes(query);
  });
  if (matches.length > 1) return "ambiguous";
  if (!matches.length) return "missing";

  const [, entry] = matches[0];
  return await cancelTrackedAgentDownload(entry) ? "cancelled" : "missing";
}

export async function cancelTrackedAgentDownload(entry: Pick<Download, "shop" | "objectId" | "timestamp">): Promise<boolean> {
  const key = levelKeys.game(entry.shop, entry.objectId);
  const stored = await downloadsSublevel.get(key);
  if (!stored || stored.timestamp !== entry.timestamp || stored.extracting ||
      !(stored.queued || stored.awaitingDebrid || stored.status === "active" || stored.status === "paused")) return false;
  const cancelled = await DownloadOrchestrator.cancelDownloadById(entry.shop, entry.objectId, entry.timestamp);
  if (cancelled && downloads.get(key)?.timestamp === entry.timestamp) downloads.delete(key);
  return cancelled;
}
