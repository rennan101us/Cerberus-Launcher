import fs from "node:fs";
import path from "node:path";

export type SilentInstallerKind = "inno" | "nsis" | "unknown";

const HEADER_SCAN_BYTES = 262_144; // 256 KB

export const detectInstallerKind = (filePath: string): SilentInstallerKind => {
  try {
    const fd = fs.openSync(filePath, "r");
    try {
      const buffer = Buffer.allocUnsafe(HEADER_SCAN_BYTES);
      const bytesRead = fs.readSync(fd, buffer, 0, HEADER_SCAN_BYTES, 0);
      const chunk = buffer.subarray(0, bytesRead);

      if (
        chunk.includes("Inno Setup") ||
        chunk.includes("JR.Inno.Setup") ||
        chunk.includes("InnoSetupLdrWindow")
      ) {
        return "inno";
      }
      if (chunk.includes("NullsoftInst") || chunk.includes("Nullsoft.NSIS")) {
        return "nsis";
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // ignore read errors
  }

  return "unknown";
};

export const toWineWindowsPath = (unixPath: string): string => {
  const normalized = path.resolve(unixPath);
  return `Z:${normalized.replace(/\//g, "\\")}`;
};

export const buildSilentInstallerArgs = (
  kind: SilentInstallerKind,
  windowsDestDir: string
): string[] => {
  if (kind === "inno") {
    return [
      "/VERYSILENT",
      "/SUPPRESSMSGBOXES",
      "/NORESTART",
      "/SP-",
      `/DIR=${windowsDestDir}`,
    ];
  }

  if (kind === "nsis") {
    return ["/S", `/D=${windowsDestDir}`];
  }

  return [];
};

export const parseUnarcProgressPercent = (line: string): number | null => {
  const match = /PROGRESS:\s*(\d+(?:\.\d+)?)\s*%?/i.exec(line);
  if (!match) return null;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, value));
};

export const computeInstallerProgressPercent = (
  extractedBytes: number,
  expectedBytes: number
): number => {
  if (expectedBytes <= 0 || extractedBytes <= 0) return 0;
  const ratio = (extractedBytes / expectedBytes) * 100;
  return Math.max(0, Math.min(99, Math.floor(ratio)));
};

export const estimateInstallerSourceBytes = async (
  installerPath: string
): Promise<number> => {
  try {
    const dir = path.dirname(installerPath);
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const lower = entry.name.toLowerCase();
      if (
        lower.endsWith(".bin") ||
        lower.endsWith(".doi") ||
        lower.endsWith(".arc") ||
        lower.endsWith(".exe") ||
        lower.endsWith(".msi")
      ) {
        const stat = await fs.promises
          .stat(path.join(dir, entry.name))
          .catch(() => null);
        if (stat) total += stat.size;
      }
    }
    // Typical repack compression ratio (~1.6x expanded size)
    return Math.round(total * 1.6);
  } catch {
    return 0;
  }
};
