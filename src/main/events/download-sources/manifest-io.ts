import path from "node:path";
import fs from "node:fs/promises";
import { app, dialog } from "electron";
import { registerEvent } from "../register-event";
import { downloadSourcesSublevel } from "@main/level";
import { addDownloadSource } from "./add-download-source";
import { logger } from "@main/services";
import { ExternalProviderService } from "@main/services/providers/external-provider-service";

interface ManifestEntry {
  name?: string;
  url?: string;
  kind?: "hydra" | "switch" | "pc-port" | "master";
  adapter?: string;
}

registerEvent("exportDownloadSourcesManifest", async () => {
  const sources = await downloadSourcesSublevel.values().all();
  const result = await dialog.showSaveDialog({
    title: "Exportar Master Manifest do Cerberus",
    defaultPath: "cerberus-master-manifest.json",
    filters: [{ name: "JSON", extensions: ["json"] }],
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true, count: 0 };
  }

  const payload = {
    schema: "cerberus-source-manifest/v1",
    name: "Cerberus Master Sources",
    version: "1.0.0",
    updatedAt: new Date().toISOString(),
    sources: sources
      .filter((s) => s.sourceKind !== "master" && Boolean(s.url))
      .map((s) => ({
        name: s.name,
        url: s.url,
        kind: s.sourceKind || "hydra",
        ...(s.adapter ? { adapter: s.adapter } : {}),
      })),
  };

  await fs.writeFile(result.filePath, JSON.stringify(payload, null, 2), "utf8");
  return {
    canceled: false,
    filePath: result.filePath,
    count: payload.sources.length,
  };
});

registerEvent("importDownloadSourcesManifest", async (event) => {
  const result = await dialog.showOpenDialog({
    title: "Importar Master Manifest do Cerberus",
    properties: ["openFile"],
    filters: [{ name: "JSON", extensions: ["json"] }],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return {
      canceled: true,
      importedCount: 0,
      skippedCount: 0,
      failedCount: 0,
    };
  }

  const raw = await fs.readFile(result.filePaths[0], "utf8");
  const parsed = JSON.parse(raw) as { sources?: ManifestEntry[] };
  if (!Array.isArray(parsed?.sources)) {
    throw new Error("Arquivo inválido: campo 'sources' não encontrado.");
  }

  await fs
    .writeFile(ExternalProviderService.getManifestPath(), raw, "utf8")
    .catch(() => {});

  const existing = await downloadSourcesSublevel.values().all();
  const existingUrls = new Set(
    existing.map((s) => s.url?.trim().toLowerCase()).filter(Boolean)
  );

  let importedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const entry of parsed.sources) {
    const url = entry?.url?.trim();
    if (!url) continue;
    if (existingUrls.has(url.toLowerCase())) {
      skippedCount++;
      continue;
    }
    try {
      await addDownloadSource(event, url, {
        name: entry.name,
        kind: entry.kind === "master" ? "auto" : entry.kind,
      });
      existingUrls.add(url.toLowerCase());
      importedCount++;
    } catch (err) {
      logger.warn(`[ManifestImport] Failed to import ${url}:`, err);
      failedCount++;
    }
  }

  return { canceled: false, importedCount, skippedCount, failedCount };
});

const GENERIC_LOCAL_PROVIDER_CJS = `/**
 * Generic Cerberus FeedProvider (.cjs)
 * Reads entries from the user's own imported JSON manifest/sources and
 * resolves Steam AppID + official Steam cover art via Steam's public API.
 */
const fs = require("node:fs");
const path = require("node:path");

const steamCache = new Map();
let feedCache = { ts: 0, items: [] };
const FEED_TTL_MS = 1000 * 60 * 15;

function getManifestPath() {
  if (process.env.CERBERUS_MANIFEST_PATH) {
    return process.env.CERBERUS_MANIFEST_PATH;
  }
  try {
    const { app } = require("electron");
    return path.join(app.getPath("userData"), "cerberus-master-manifest.json");
  } catch {
    return path.resolve(process.cwd(), "cerberus-master-manifest.json");
  }
}

function cleanTitleForSearch(raw) {
  return String(raw || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:v?\d+(?:\.\d+)+|build\s*\d+|repack|portable|goty|complete edition|deluxe edition|ultimate edition)\b/gi, " ")
    .replace(/[-–—:|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function resolveSteamApp(rawTitle) {
  const query = cleanTitleForSearch(rawTitle);
  if (!query || query.length < 2) return null;
  const key = query.toLowerCase();
  if (steamCache.has(key)) return steamCache.get(key);

  try {
    const url = "https://store.steampowered.com/api/storesearch/?term=" + encodeURIComponent(query) + "&l=english&cc=US";
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data?.items) ? data.items[0] : null;
    if (!first?.id) {
      steamCache.set(key, null);
      return null;
    }
    const appId = String(first.id);
    const resolved = {
      objectId: appId,
      shop: "steam",
      title: first.name || query,
      iconUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + appId + "/header.jpg",
      coverImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + appId + "/header.jpg",
      libraryImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + appId + "/library_600x900_2x.jpg",
      libraryHeroImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + appId + "/library_hero.jpg",
    };
    steamCache.set(key, resolved);
    return resolved;
  } catch {
    return null;
  }
}

async function fetchAllDownloadsFromManifest(limit = 24) {
  if (Date.now() - feedCache.ts < FEED_TTL_MS && feedCache.items.length > 0) {
    return feedCache.items;
  }

  const manifestPath = getManifestPath();
  if (!fs.existsSync(manifestPath)) return [];

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const sources = Array.isArray(manifest?.sources) ? manifest.sources : [];
  const rawItems = [];

  for (const src of sources) {
    if (!src?.url) continue;
    try {
      const res = await fetch(src.url, { headers: { Accept: "application/json" } });
      if (!res.ok) continue;
      const data = await res.json();
      const downloads = Array.isArray(data?.downloads) ? data.downloads : [];
      for (const entry of downloads) {
        if (!entry?.title) continue;
        rawItems.push({
          title: entry.title,
          uploadDate: entry.uploadDate || new Date(0).toISOString(),
          sourceName: src.name || "Imported Source",
        });
      }
    } catch {
      // Skip unreachable sources
    }
  }

  rawItems.sort(
    (a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime()
  );

  const resolvedItems = [];
  const seenAppIds = new Set();
  for (const entry of rawItems.slice(0, limit * 2)) {
    if (resolvedItems.length >= limit) break;
    const steam = await resolveSteamApp(entry.title);
    if (!steam || seenAppIds.has(steam.objectId)) continue;
    seenAppIds.add(steam.objectId);
    resolvedItems.push({
      ...steam,
      downloadSources: [entry.sourceName],
    });
  }

  feedCache = { ts: Date.now(), items: resolvedItems };
  return resolvedItems;
}

module.exports = {
  id: "local-sources-feed",
  sourceFingerprints: [],
  async getLatest() {
    return fetchAllDownloadsFromManifest(24);
  },
  async getTrending() {
    const items = await fetchAllDownloadsFromManifest(24);
    return items.slice(0, 12);
  },
  async search(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    const items = await fetchAllDownloadsFromManifest(24);
    return items
      .filter((i) => i.title.toLowerCase().includes(q))
      .map((i) => ({ title: i.title, postUrl: "" }));
  },
};
`;

registerEvent("exportFeedProvider", async () => {
  const result = await dialog.showSaveDialog({
    title: "Exportar Provider (.cjs)",
    defaultPath: "cerberus-local-sources-provider.cjs",
    filters: [{ name: "Provider CommonJS", extensions: ["cjs"] }],
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }

  await fs.writeFile(result.filePath, GENERIC_LOCAL_PROVIDER_CJS, "utf8");
  return { canceled: false, filePath: result.filePath };
});

registerEvent("importFeedProvider", async () => {
  const result = await dialog.showOpenDialog({
    title: "Importar Provider (.cjs)",
    properties: ["openFile"],
    filters: [{ name: "Provider CommonJS", extensions: ["cjs"] }],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, providerCount: 0 };
  }

  const targetDir = path.join(app.getPath("userData"), "providers");
  await fs.mkdir(targetDir, { recursive: true });
  const srcPath = result.filePaths[0];
  const fileName = path.basename(srcPath);
  await fs.copyFile(srcPath, path.join(targetDir, fileName));
  const files = (await fs.readdir(targetDir)).filter((f) => f.endsWith(".cjs"));
  ExternalProviderService.reloadProviders();

  return { canceled: false, fileName, providerCount: files.length };
});

registerEvent("getExternalProviderStatus", async () => {
  return ExternalProviderService.getStatus();
});

registerEvent(
  "importExternalProviderFiles",
  async (event, providedPaths?: string[]) => {
    let selectedPaths = Array.isArray(providedPaths)
      ? providedPaths.filter((p) => typeof p === "string" && p.trim().length > 0)
      : [];

    if (selectedPaths.length === 0) {
      const result = await dialog.showOpenDialog({
        title: "Import Provider (.cjs) or Manifest (.json)",
        properties: ["openFile", "multiSelections"],
        filters: [
          { name: "Cerberus Provider / Manifest", extensions: ["cjs", "json"] },
        ],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return {
          canceled: true,
          importedProviders: [] as string[],
          importedSourcesCount: 0,
          status: ExternalProviderService.getStatus(),
        };
      }
      selectedPaths = result.filePaths;
    }

    const providersDir = ExternalProviderService.getProvidersDir();
    await fs.mkdir(providersDir, { recursive: true });

    const importedProviders: string[] = [];
    let importedSourcesCount = 0;

    for (const filePath of selectedPaths) {
      const lower = filePath.toLowerCase();
      if (lower.endsWith(".cjs")) {
        const fileName = path.basename(filePath);
        await fs.copyFile(filePath, path.join(providersDir, fileName));
        importedProviders.push(fileName);
      } else if (lower.endsWith(".json")) {
        try {
          const raw = await fs.readFile(filePath, "utf8");
          const parsed = JSON.parse(raw) as { sources?: ManifestEntry[] };
          if (Array.isArray(parsed?.sources)) {
            await fs
              .writeFile(ExternalProviderService.getManifestPath(), raw, "utf8")
              .catch(() => {});
            const existing = await downloadSourcesSublevel.values().all();
            const existingUrls = new Set(
              existing.map((s) => s.url?.trim().toLowerCase()).filter(Boolean)
            );
            for (const entry of parsed.sources) {
              const url = entry?.url?.trim();
              if (!url || existingUrls.has(url.toLowerCase())) continue;
              try {
                await addDownloadSource(event, url, {
                  name: entry.name,
                  kind: entry.kind === "master" ? "auto" : entry.kind,
                });
                existingUrls.add(url.toLowerCase());
                importedSourcesCount++;
              } catch (err) {
                logger.warn(`[ProviderImport] Failed to add ${url}:`, err);
              }
            }
          }
        } catch (err) {
          logger.warn(`[ProviderImport] Invalid JSON ${filePath}:`, err);
        }
      }
    }

    const status = ExternalProviderService.reloadProviders();
    return {
      canceled: false,
      importedProviders,
      importedSourcesCount,
      status,
    };
  }
);
