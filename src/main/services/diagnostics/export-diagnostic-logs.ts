import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const REDACTION_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._\-~+/]+=*/gi, "Bearer [REDACTED]"],
  [/AIzaSy[A-Za-z0-9_-]{20,}/g, "[REDACTED_GOOGLE_KEY]"],
  [/sk-[A-Za-z0-9_-]{20,}/g, "[REDACTED_API_KEY]"],
  [/ghp_[A-Za-z0-9]{20,}/g, "[REDACTED_GH_TOKEN]"],
  [/\/Users\/[^/\s"'<>]+/g, "/Users/[REDACTED]"],
  [/C:\\Users\\[^\\\s"'<>]+/gi, "C:\\Users\\[REDACTED]"],
  [/\/home\/[^/\s"'<>]+/g, "/home/[REDACTED]"],
];

export function sanitizeDiagnosticText(input: string): string {
  let sanitized = input;
  for (const [pattern, replacement] of REDACTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement);
  }
  return sanitized;
}

export async function buildSanitizedDiagnosticBundle(options: {
  logDir: string;
  appVersion: string;
  maxBytesPerFile?: number;
}): Promise<string> {
  const maxBytes = options.maxBytesPerFile ?? 256 * 1024;
  const header = [
    "=== Cerberus Launcher Diagnostic Report ===",
    `Timestamp: ${new Date().toISOString()}`,
    `App Version: ${options.appVersion}`,
    `Platform: ${process.platform} (${os.arch()})`,
    `OS Release: ${os.release()}`,
    "",
  ].join("\n");

  const sections: string[] = [header];

  try {
    const entries = await fs.readdir(options.logDir);
    const logFiles = entries
      .filter((name) => name.endsWith(".log") || name.endsWith(".txt"))
      .sort()
      .slice(-5);

    for (const fileName of logFiles) {
      const fullPath = path.join(options.logDir, fileName);
      const raw = await fs.readFile(fullPath, "utf8").catch(() => "");
      const tail = raw.length > maxBytes ? raw.slice(-maxBytes) : raw;
      sections.push(`--- FILE: ${fileName} ---`);
      sections.push(sanitizeDiagnosticText(tail));
      sections.push("");
    }
  } catch {
    sections.push("(No log files found in log directory)");
  }

  return sections.join("\n");
}
