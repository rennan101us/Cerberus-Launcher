import fs from "node:fs";
import path from "node:path";

export interface CerberusMiniAvatars {
  neutral: string;
  happy: string;
  headpat: string;
  attention: string;
}

const MODE_FILES: Record<keyof CerberusMiniAvatars, { svg: string; res: string }> = {
  neutral: {
    svg: "Cerberus_Neutral_Idle_Motion.svg",
    res: "cerberus-neutral-idle-motion.svg",
  },
  happy: {
    svg: "Expressions/Cerberus_Happy_Idle.svg",
    res: "cerberus-happy-idle.svg",
  },
  headpat: {
    svg: "Expressions/Cerberus_Head_Pat.svg",
    res: "cerberus-head-pat.svg",
  },
  attention: {
    svg: "Expressions/Cerberus_Attention_Idle.svg",
    res: "cerberus-attention-idle.svg",
  },
};

let cachedAvatars: CerberusMiniAvatars | null = null;

async function resolveSvgDataUri(svgName: string, resName: string): Promise<string> {
  let appPath = "";
  try {
    const { app } = await import("electron");
    appPath = app?.getAppPath?.() || "";
  } catch {
    // ignore
  }
  const resourcesPath =
    typeof process !== "undefined" && (process as { resourcesPath?: string }).resourcesPath
      ? (process as { resourcesPath?: string }).resourcesPath!
      : "";

  const candidates = [
    resourcesPath ? path.join(resourcesPath, resName) : "",
    resourcesPath ? path.join(resourcesPath, "app.asar.unpacked/resources", resName) : "",
    appPath ? path.join(appPath, "build", svgName) : "",
    appPath ? path.join(appPath, "resources", resName) : "",
    appPath ? path.join(appPath, "src/renderer/src/assets", path.basename(svgName)) : "",
    path.resolve(process.cwd(), "build", svgName),
    path.resolve(process.cwd(), "resources", resName),
  ].filter(Boolean);

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath);
        return `data:image/svg+xml;base64,${raw.toString("base64")}`;
      }
    } catch {
      // try next candidate
    }
  }
  return "";
}

export async function loadCerberusMiniAvatars(): Promise<CerberusMiniAvatars> {
  if (cachedAvatars && cachedAvatars.neutral) return cachedAvatars;
  const [neutral, happy, headpat, attention] = await Promise.all([
    resolveSvgDataUri(MODE_FILES.neutral.svg, MODE_FILES.neutral.res),
    resolveSvgDataUri(MODE_FILES.happy.svg, MODE_FILES.happy.res),
    resolveSvgDataUri(MODE_FILES.headpat.svg, MODE_FILES.headpat.res),
    resolveSvgDataUri(MODE_FILES.attention.svg, MODE_FILES.attention.res),
  ]);
  cachedAvatars = {
    neutral,
    happy: happy || neutral,
    headpat: headpat || happy || neutral,
    attention: attention || neutral,
  };
  return cachedAvatars;
}
