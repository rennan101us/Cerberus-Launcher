import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface UserHardwareSnapshot {
  osPlatform: string;
  osVersion: string;
  ramGb: number;
  cpuModel: string;
  cpuCores: number;
  gpuModel: string;
  gpuCores: number | null;
}

export const PRIMARY_COMPATIBILITY_SOURCES = [
  { id: "steam", domain: "store.steampowered.com", label: "Steam" },
  { id: "epic", domain: "store.epicgames.com", label: "Epic Games" },
  { id: "codeweavers", domain: "codeweavers.com/compatibility", label: "CodeWeavers Compatibility" },
  { id: "applegamingwiki", domain: "applegamingwiki.com", label: "AppleGamingWiki" },
  { id: "macgamingdb", domain: "macgamingdb.app", label: "MacGamingDB" },
] as const;

export interface CompatibilitySourceResult {
  source: string;
  title: string;
  url: string;
  snippet: string;
  isPrimarySource: boolean;
}

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

let cachedHardware: UserHardwareSnapshot | null = null;

export async function getUserHardwareSnapshot(): Promise<UserHardwareSnapshot> {
  if (cachedHardware) return cachedHardware;

  const cpus = os.cpus();
  const ramGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  let osVersion = os.release();
  let gpuModel = "Unknown GPU";
  let gpuCores: number | null = null;

  if (process.platform === "darwin") {
    try {
      const { stdout: swVers } = await execFileAsync("sw_vers", ["-productVersion"], {
        timeout: 2500,
      });
      if (swVers.trim()) osVersion = `macOS ${swVers.trim()}`;
    } catch {}

    try {
      const { stdout: spOut } = await execFileAsync(
        "system_profiler",
        ["SPDisplaysDataType", "-json"],
        { timeout: 3500 }
      );
      const parsed = JSON.parse(spOut);
      const displays = Array.isArray(parsed?.SPDisplaysDataType)
        ? parsed.SPDisplaysDataType
        : [];
      const first = displays[0];
      if (first) {
        if (typeof first.sppci_model === "string") gpuModel = first.sppci_model;
        const rawCores = first.sppci_cores ?? first._name;
        const coresNum = Number.parseInt(String(rawCores ?? ""), 10);
        if (Number.isFinite(coresNum) && coresNum > 0) gpuCores = coresNum;
      }
    } catch {}
  }

  cachedHardware = {
    osPlatform: process.platform,
    osVersion,
    ramGb,
    cpuModel: cpus[0]?.model?.trim() || "Unknown CPU",
    cpuCores: cpus.length,
    gpuModel,
    gpuCores,
  };

  return cachedHardware;
}

export function formatHardwareForPrompt(hw: UserHardwareSnapshot): string {
  const gpuCoresStr = hw.gpuCores ? ` (${hw.gpuCores} GPU cores)` : "";
  return [
    "### HARDWARE REAL DO USUÁRIO (BENCHMARK CERBERUS):",
    `- Sistema Operacional: ${hw.osVersion} (${hw.osPlatform})`,
    `- RAM: ${hw.ramGb} GB`,
    `- CPU: ${hw.cpuModel} (${hw.cpuCores} cores)`,
    `- GPU: ${hw.gpuModel}${gpuCoresStr}`,
  ].join("\n");
}

function isPrimaryCompatibilityUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return PRIMARY_COMPATIBILITY_SOURCES.some((src) => lower.includes(src.domain));
}

function identifyCompatibilitySource(url: string): string {
  const lower = url.toLowerCase();
  for (const src of PRIMARY_COMPATIBILITY_SOURCES) {
    if (lower.includes(src.domain)) return src.label;
  }
  return url.replace(/^https?:\/\//, "").split("/")[0] || "Web";
}

function parseDdgLinks(html: string): Array<{ title: string; url: string; snippet: string }> {
  const results: Array<{ title: string; url: string; snippet: string }> = [];
  const regex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null && results.length < 8) {
    const rawHref = match[1];
    const title = match[2].replace(/<[^>]+>/g, "").trim();
    const uddgMatch = /uddg=([^&]+)/.exec(rawHref);
    const url = uddgMatch ? decodeURIComponent(uddgMatch[1]) : rawHref;
    if (url.startsWith("http") && title) {
      results.push({ title, url, snippet: "" });
    }
  }
  return results;
}

async function fetchDdg(query: string): Promise<string> {
  const res = await fetch(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(4500),
    }
  );
  return res.ok ? await res.text() : "";
}

export async function searchGameCompatibilitySources(
  gameTitle: string,
  maxResults = 5
): Promise<CompatibilitySourceResult[]> {
  const cleanGame = gameTitle.trim();
  if (!cleanGame) return [];

  const siteFilter = PRIMARY_COMPATIBILITY_SOURCES.map((s) => `site:${s.domain}`).join(" OR ");
  const primaryHtml = await fetchDdg(`${cleanGame} (${siteFilter})`).catch(() => "");
  const primaryParsed = parseDdgLinks(primaryHtml)
    .filter((item) => isPrimaryCompatibilityUrl(item.url))
    .slice(0, maxResults)
    .map((item) => ({
      source: identifyCompatibilitySource(item.url),
      title: item.title,
      url: item.url,
      snippet: item.snippet,
      isPrimarySource: true,
    }));

  if (primaryParsed.length > 0) {
    return primaryParsed;
  }

  // Fallback para web aberta apenas se nenhuma das 5 fontes oficiais retornar resultado
  const fallbackHtml = await fetchDdg(`${cleanGame} macOS Apple Silicon compatibility requirements`).catch(
    () => ""
  );
  return parseDdgLinks(fallbackHtml)
    .slice(0, maxResults)
    .map((item) => ({
      source: identifyCompatibilitySource(item.url),
      title: item.title,
      url: item.url,
      snippet: item.snippet,
      isPrimarySource: false,
    }));
}
