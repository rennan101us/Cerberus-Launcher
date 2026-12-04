import fs from "node:fs";
import path from "node:path";

export interface SoundwaveAudioPack {
  pluck: string;
  headpat: string[];
  pout: string[];
  toast: string[];
}

let cachedPack: SoundwaveAudioPack | null = null;

async function resolveSoundDir(): Promise<string> {
  let appPath = "";
  try {
    const { app } = await import("electron");
    appPath = app?.getAppPath?.() || "";
  } catch {}

  const resourcesPath =
    typeof process !== "undefined" && (process as { resourcesPath?: string }).resourcesPath
      ? (process as { resourcesPath?: string }).resourcesPath!
      : "";

  const candidates = [
    resourcesPath ? path.join(resourcesPath, "sounds", "cerberus") : "",
    resourcesPath
      ? path.join(resourcesPath, "app.asar.unpacked", "resources", "sounds", "cerberus")
      : "",
    appPath ? path.join(appPath, "resources", "sounds", "cerberus") : "",
    path.resolve(process.cwd(), "resources", "sounds", "cerberus"),
    path.resolve(__dirname, "../../resources/sounds/cerberus"),
    path.resolve(__dirname, "../../../resources/sounds/cerberus"),
    path.resolve(__dirname, "../../../../resources/sounds/cerberus"),
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) return dir;
    } catch {}
  }

  return "";
}

function readAudioDataUri(dir: string, filename: string): string {
  if (!dir) return "";
  const fullPath = path.join(dir, filename);
  try {
    if (!fs.existsSync(fullPath)) return "";
    const buf = fs.readFileSync(fullPath);
    if (buf.length < 64) return "";
    const mime = filename.endsWith(".wav") ? "audio/wav" : "audio/mpeg";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return "";
  }
}

export async function loadSoundwaveAudioPack(): Promise<SoundwaveAudioPack> {
  if (cachedPack) return cachedPack;

  const dir = await resolveSoundDir();
  const pluck = readAudioDataUri(dir, "headpat-pluck.wav");
  const headpat = [
    "headpat-soft-1.mp3",
    "headpat-soft-2.mp3",
    "headpat-soft-3.mp3",
    "headpat-soft-4.mp3",
  ]
    .map((f) => readAudioDataUri(dir, f))
    .filter(Boolean);

  const pout = [
    "pout-1.mp3",
    "pout-2.mp3",
    "pout-3.mp3",
    "pout-4.mp3",
  ]
    .map((f) => readAudioDataUri(dir, f))
    .filter(Boolean);

  // PT-BR Expressivo (100% português)
  const toast = [
    "toast-op2-pt-1-opa.mp3",
    "toast-op2-pt-2-ei.mp3",
    "toast-op2-pt-3-psiu.mp3",
    "toast-op2-pt-4-olha.mp3",
    "toast-op2-pt-5-chegou.mp3",
  ]
    .map((f) => readAudioDataUri(dir, f))
    .filter(Boolean);

  cachedPack = { pluck, headpat, pout, toast };
  return cachedPack;
}
