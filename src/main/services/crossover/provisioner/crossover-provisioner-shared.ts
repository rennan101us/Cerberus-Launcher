import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const execFileAsync = promisify(execFile);

export const HEAD_BOTTLE_DLL_OVERRIDES: Record<string, string> = {
  "*autorun.exe": "native,builtin",
  "*ctfmon.exe": "builtin",
  "*ddhelp.exe": "builtin",
  "*docbox.api": "",
  "*findfast.exe": "builtin",
  "*ieinfo5.ocx": "builtin",
  "*maildoff.exe": "builtin",
  "*mdm.exe": "builtin",
  "*mosearch.exe": "builtin",
  "*msiexec.exe": "builtin",
  "*pstores.exe": "builtin",
  "*user.exe": "native,builtin",
  amstream: "native, builtin",
  "api-ms-win-core-console-l1-1-0": "native, builtin",
  "api-ms-win-core-datetime-l1-1-0": "native, builtin",
  "api-ms-win-core-debug-l1-1-0": "native, builtin",
  "api-ms-win-core-errorhandling-l1-1-0": "native, builtin",
  "api-ms-win-core-file-l1-1-0": "native, builtin",
  "api-ms-win-core-file-l1-2-0": "native, builtin",
  "api-ms-win-core-file-l2-1-0": "native, builtin",
  "api-ms-win-core-handle-l1-1-0": "native, builtin",
  "api-ms-win-core-heap-l1-1-0": "native, builtin",
  "api-ms-win-core-interlocked-l1-1-0": "native, builtin",
  "api-ms-win-core-libraryloader-l1-1-0": "native, builtin",
  "api-ms-win-core-localization-l1-2-0": "native, builtin",
  "api-ms-win-core-memory-l1-1-0": "native, builtin",
  "api-ms-win-core-namedpipe-l1-1-0": "native, builtin",
  "api-ms-win-core-processenvironment-l1-1-0": "native, builtin",
  "api-ms-win-core-processthreads-l1-1-0": "native, builtin",
  "api-ms-win-core-processthreads-l1-1-1": "native, builtin",
  "api-ms-win-core-profile-l1-1-0": "native, builtin",
  "api-ms-win-core-rtlsupport-l1-1-0": "native, builtin",
  "api-ms-win-core-string-l1-1-0": "native, builtin",
  "api-ms-win-core-synch-l1-1-0": "native, builtin",
  "api-ms-win-core-synch-l1-2-0": "native, builtin",
  "api-ms-win-core-sysinfo-l1-1-0": "native, builtin",
  "api-ms-win-core-timezone-l1-1-0": "native, builtin",
  "api-ms-win-core-util-l1-1-0": "native, builtin",
  "api-ms-win-crt-conio-l1-1-0": "native, builtin",
  "api-ms-win-crt-convert-l1-1-0": "native, builtin",
  "api-ms-win-crt-environment-l1-1-0": "native, builtin",
  "api-ms-win-crt-filesystem-l1-1-0": "native, builtin",
  "api-ms-win-crt-heap-l1-1-0": "native, builtin",
  "api-ms-win-crt-locale-l1-1-0": "native, builtin",
  "api-ms-win-crt-math-l1-1-0": "native, builtin",
  "api-ms-win-crt-multibyte-l1-1-0": "native, builtin",
  "api-ms-win-crt-private-l1-1-0": "native, builtin",
  "api-ms-win-crt-process-l1-1-0": "native, builtin",
  "api-ms-win-crt-runtime-l1-1-0": "native, builtin",
  "api-ms-win-crt-stdio-l1-1-0": "native, builtin",
  "api-ms-win-crt-string-l1-1-0": "native, builtin",
  "api-ms-win-crt-time-l1-1-0": "native, builtin",
  "api-ms-win-crt-utility-l1-1-0": "native, builtin",
  atl: "native, builtin",
  concrt140: "native, builtin",
  crypt32: "native, builtin",
  d3dxof: "native, builtin",
  dciman32: "native",
  devenum: "native, builtin",
  dnet: "native",
  dplay: "native, builtin",
  "dplaysvr.exe": "native, builtin",
  dplayx: "native, builtin",
  dpnaddr: "native, builtin",
  dpnet: "native, builtin",
  dpnhpast: "native, builtin",
  dpnhupnp: "native, builtin",
  dpnlobby: "native, builtin",
  "dpnsvr.exe": "native, builtin",
  dpnwsock: "native, builtin",
  dxdiagn: "native, builtin",
  "eossdk-win64-shipping": "native",
  "eossdk-win64-shipping.dll": "native",
  "eossdk-win64-shipping.of": "native",
  "EOSSDK-Win64-Shipping": "native",
  "EOSSDK-Win64-Shipping.dll": "native",
  "EOSSDK-Win64-Shipping.of": "native",
  "hhctrl.ocx": "native, builtin",
  hlink: "native, builtin",
  iernonce: "native, builtin",
  itss: "native, builtin",
  jscript: "native, builtin",
  mlang: "native, builtin",
  mshtml: "native, builtin",
  msi: "builtin",
  msvcirt: "native, builtin",
  msvcp140: "native, builtin",
  msvcp140_1: "native,builtin",
  msvcp140_2: "native,builtin",
  msvcrt40: "native, builtin",
  msvcrtd: "native, builtin",
  msxml3: "native, builtin",
  nvapi64: "native,builtin",
  odbc32: "native, builtin",
  odbccp32: "native, builtin",
  ole32: "builtin",
  oleaut32: "builtin",
  olepro32: "builtin",
  onlinefix64: "native",
  OnlineFix64: "native",
  "OnlineFix64.dll": "native",
  quartz: "native, builtin",
  riched20: "native, builtin",
  riched32: "native, builtin",
  rpcrt4: "builtin",
  rsabase: "native, builtin",
  secur32: "native, builtin",
  shdoclc: "native, builtin",
  shdocvw: "native, builtin",
  softpub: "native, builtin",
  steam_api64: "native",
  steamoverlay64: "native",
  ucrtbase: "native, builtin",
  urlmon: "native, builtin",
  vcamp140: "native, builtin",
  vccorlib140: "native, builtin",
  vcomp140: "native, builtin",
  vcruntime140: "native, builtin",
  vcruntime140_1: "native,builtin",
  wininet: "builtin",
  winm: "native,builtin",
  winmm: "native,builtin",
  "winmm.dll": "native,builtin",
  wintrust: "native, builtin",
  "wscript.exe": "native, builtin",
};

export const toSimpleWinPath = (
  posixPath: string,
  bottleDir: string
): string => {
  const driveC = path.join(bottleDir, "drive_c");
  const absPath = path.resolve(posixPath);
  const rel = path.relative(driveC, absPath);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    return rel ? `C:\\${rel.split(path.sep).join("\\")}` : "C:\\";
  }
  return `Z:\\${absPath.replace(/^\/+/, "").split(path.sep).join("\\")}`;
};

export const hasRealGamesInsideBottle = async (
  bottleDir: string
): Promise<boolean> => {
  const gameFolders = [
    path.join(bottleDir, "drive_c", "Games"),
    path.join(bottleDir, "drive_c", "GOG Games"),
    path.join(bottleDir, "drive_c", "Program Files (x86)", "DODI-Repacks"),
    path.join(bottleDir, "drive_c", "Program Files", "DODI-Repacks"),
  ];

  const hasExeRecursive = async (
    dir: string,
    depth: number
  ): Promise<boolean> => {
    if (depth > 3 || !fs.existsSync(dir)) return false;
    const entries = await fs.promises
      .readdir(dir, { withFileTypes: true })
      .catch(() => []);
    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith(".exe")) {
        return true;
      }
      if (entry.isDirectory()) {
        if (await hasExeRecursive(path.join(dir, entry.name), depth + 1)) {
          return true;
        }
      }
    }
    return false;
  };

  for (const root of gameFolders) {
    if (await hasExeRecursive(root, 0)) {
      return true;
    }
  }
  return false;
};

export const upsertRegSection = (
  content: string,
  sectionHeaderPrefix: string,
  requiredEntries: Array<{ key: string; formattedValue: string }>
): { nextContent: string; changed: boolean } => {
  const lines = content.split(/\r?\n/);
  const sectionIdx = lines.findIndex((line) =>
    line.toLowerCase().startsWith(sectionHeaderPrefix.toLowerCase())
  );

  if (sectionIdx === -1) {
    const appended = [
      ...lines,
      "",
      `${sectionHeaderPrefix} ${Math.floor(Date.now() / 1000)}`,
      ...requiredEntries.map((item) => `"${item.key}"=${item.formattedValue}`),
      "",
    ];
    return { nextContent: appended.join("\n"), changed: true };
  }

  let sectionEndIdx = lines.length;
  for (let i = sectionIdx + 1; i < lines.length; i++) {
    if (lines[i].startsWith("[")) {
      sectionEndIdx = i;
      break;
    }
  }

  const existingKeys = new Set<string>();
  for (let i = sectionIdx + 1; i < sectionEndIdx; i++) {
    const m = lines[i].match(/^"([^"]+)"=/);
    if (m && m[1]) {
      existingKeys.add(m[1].toLowerCase());
    }
  }

  const missingLines = requiredEntries
    .filter((item) => !existingKeys.has(item.key.toLowerCase()))
    .map((item) => `"${item.key}"=${item.formattedValue}`);

  if (missingLines.length === 0) {
    return { nextContent: content, changed: false };
  }

  // Insert right before the blank lines / next section header
  let insertAt = sectionEndIdx;
  while (insertAt > sectionIdx + 1 && lines[insertAt - 1].trim() === "") {
    insertAt--;
  }

  const nextLines = [
    ...lines.slice(0, insertAt),
    ...missingLines,
    ...lines.slice(insertAt),
  ];
  return { nextContent: nextLines.join("\n"), changed: true };
};
