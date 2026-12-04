import path from "node:path";
import fs from "node:fs";
import WinReg from "winreg";
import { logger } from "../logger";
import { SystemPath } from "../system-path";
import { CrossOverDetector } from "../crossover/crossover-detector";

export const getDarwinWineSteamInstallations = async (): Promise<
  { bottleDir: string; steamLocation: string }[]
> => {
  if (process.platform !== "darwin") return [];

  const installations: { bottleDir: string; steamLocation: string }[] = [];
  try {
    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottles = await CrossOverDetector.listBottles(bottlesDir);

    const relativeSteamPaths = [
      path.join("drive_c", "Program Files (x86)", "Steam"),
      path.join("drive_c", "Program Files", "Steam"),
    ];

    for (const bottle of bottles) {
      const bottleDir = path.join(bottlesDir, bottle);
      for (const relPath of relativeSteamPaths) {
        const candidate = path.join(bottleDir, relPath);
        if (
          fs.existsSync(candidate) &&
          fs.existsSync(path.join(candidate, "steamapps"))
        ) {
          installations.push({ bottleDir, steamLocation: candidate });
        }
      }
    }
  } catch (error) {
    logger.warn(
      "[getSteamLocation] Error checking Red Wine Steam installations",
      error
    );
  }

  return installations;
};

export const resolveBottleWindowsPath = (
  bottleDir: string,
  rawPath: string
): string | null => {
  const normalized = rawPath.replaceAll("/", "\\");
  const match = normalized.match(/^([a-zA-Z]):\\(.*)$/);
  if (!match) {
    if (path.isAbsolute(rawPath) && fs.existsSync(rawPath)) return rawPath;
    return null;
  }

  const driveLetter = match[1].toLowerCase();
  const restParts = match[2].split("\\").filter(Boolean);

  if (driveLetter === "c") {
    const candidate = path.join(bottleDir, "drive_c", ...restParts);
    return fs.existsSync(candidate) ? candidate : null;
  }

  const dosdevice = path.join(bottleDir, "dosdevices", `${driveLetter}:`);
  if (fs.existsSync(dosdevice)) {
    try {
      const realTarget = fs.realpathSync(dosdevice);
      const candidate = path.join(realTarget, ...restParts);
      return fs.existsSync(candidate) ? candidate : null;
    } catch {
      return null;
    }
  }

  return null;
};

export const getSteamLocation = async () => {
  if (process.platform === "linux") {
    const home = SystemPath.getPath("home");
    const possiblePaths = [
      path.join(home, ".steam", "steam"),
      path.join(home, ".local", "share", "Steam"),
      path.join(
        home,
        ".var",
        "app",
        "com.valvesoftware.Steam",
        ".local",
        "share",
        "Steam"
      ),
      path.join(home, "snap", "steam", "common", ".local", "share", "Steam"),
    ];

    return possiblePaths.find((p) => fs.existsSync(p)) || possiblePaths[0];
  }

  if (process.platform === "darwin") {
    const nativePath = path.join(
      SystemPath.getPath("home"),
      "Library",
      "Application Support",
      "Steam"
    );
    if (fs.existsSync(path.join(nativePath, "steamapps"))) {
      return nativePath;
    }

    const wineSteamInstalls = await getDarwinWineSteamInstallations();
    if (wineSteamInstalls.length > 0) {
      return wineSteamInstalls[0].steamLocation;
    }

    return nativePath;
  }

  const regKey = new WinReg({
    hive: WinReg.HKCU,
    key: "\\Software\\Valve\\Steam",
  });

  return new Promise<string>((resolve, reject) => {
    regKey.get("SteamPath", (err, value) => {
      if (err) {
        reject(err);
      }

      if (!value) {
        reject(new Error("SteamPath not found in registry"));
      }

      resolve(value.value);
    });
  });
};

export const LIBRARY_FOLDER_MANIFESTS = [
  ["steamapps", "libraryfolders.vdf"],
  ["config", "libraryfolders.vdf"],
];

export const parseLibraryFolderPaths = (content: string) => {
  const values = [
    ...content.matchAll(/"path"\s*"([^"]+)"/g),
    ...content.matchAll(/"\d+"\s*"([^"]+)"/g),
  ].map((match) => match[1].replaceAll("\\\\", "\\"));

  return values.filter((value) => path.isAbsolute(value));
};

export const getSteamLibraryFolders = async (): Promise<string[]> => {
  const libraryFolders: string[] = [];

  const steamLocation = await getSteamLocation().catch(() => null);
  if (steamLocation && fs.existsSync(steamLocation)) {
    libraryFolders.push(steamLocation);

    for (const manifest of LIBRARY_FOLDER_MANIFESTS) {
      const content = await fs.promises
        .readFile(path.join(steamLocation, ...manifest), "utf8")
        .catch(() => null);

      if (!content) continue;

      const parsed = parseLibraryFolderPaths(content);
      if (parsed.length > 0) {
        libraryFolders.push(...parsed);
      }
    }
  }

  if (process.platform === "darwin") {
    const wineSteamInstalls = await getDarwinWineSteamInstallations();
    for (const { bottleDir, steamLocation: wineLoc } of wineSteamInstalls) {
      libraryFolders.push(wineLoc);

      for (const manifest of LIBRARY_FOLDER_MANIFESTS) {
        const content = await fs.promises
          .readFile(path.join(wineLoc, ...manifest), "utf8")
          .catch(() => null);

        if (!content) continue;

        const rawPaths = [
          ...content.matchAll(/"path"\s*"([^"]+)"/g),
          ...content.matchAll(/"\d+"\s*"([^"]+)"/g),
        ].map((m) => m[1]);

        for (const raw of rawPaths) {
          const resolved = resolveBottleWindowsPath(bottleDir, raw);
          if (resolved) {
            libraryFolders.push(resolved);
          }
        }
      }
    }
  }

  return [...new Set(libraryFolders.filter((f) => fs.existsSync(f)))];
};

export const steamLanguageByLocale: Record<string, string> = {
  ar: "arabic",
  bg: "bulgarian",
  cs: "czech",
  da: "danish",
  de: "german",
  en: "english",
  es: "spanish",
  fi: "finnish",
  fr: "french",
  hu: "hungarian",
  id: "indonesian",
  it: "italian",
  ja: "japanese",
  ko: "koreana",
  nb: "norwegian",
  nl: "dutch",
  pl: "polish",
  "pt-BR": "brazilian",
  "pt-PT": "portuguese",
  ro: "romanian",
  ru: "russian",
  sv: "swedish",
  tr: "turkish",
  uk: "ukrainian",
  "zh-CN": "schinese",
  "zh-TW": "tchinese",
  zh: "schinese",
};

export const getSteamLanguage = (language: string) => {
  return (
    steamLanguageByLocale[language] ??
    steamLanguageByLocale[language.split("-")[0]] ??
    "english"
  );
};
