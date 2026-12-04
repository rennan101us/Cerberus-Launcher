import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { EmulatorBinary, EmulatorSystem } from "@types";
import { KNOWN_BINARIES } from "../../../emulators/known-binaries";
import { dolphinUserDirectoryCandidates } from "../../../emulators/emulator-log-paths";
import { retroArchConfigCandidates } from "../../../retroarch/retroarch-config-paths";
import type { EmulatorSessionSystem } from "../../../emulators/emulator-session-tracker";
import { type RetroAchievementsEmulatorAccount } from "../../retro-achievements-emulator-account";

export type CredentialEmulator = "retroarch" | "pcsx2" | "ppsspp" | "dolphin";

export interface CredentialTarget {
  emulator: CredentialEmulator;
  executablePath: string | null;
}

export interface CredentialHandler {
  apply: (
    executablePath: string | null,
    account: RetroAchievementsEmulatorAccount
  ) => Promise<string | null>;
}

export const BINARY_TO_EMULATOR: Partial<Record<EmulatorBinary, CredentialEmulator>> =
  {
    pcsx2: "pcsx2",
    ppsspp: "ppsspp",
    dolphin: "dolphin",
  };

export const SYSTEM_TO_EMULATOR: Partial<
  Record<EmulatorSessionSystem, CredentialEmulator | null>
> = {
  ps1: null,
  ps2: "pcsx2",
  ps3: null,
  ps4: null,
  psp: "ppsspp",
  dolphin: "dolphin",
};

export const getCredentialEmulatorForSystem = (
  system: EmulatorSessionSystem
): CredentialEmulator | null =>
  system in SYSTEM_TO_EMULATOR
    ? (SYSTEM_TO_EMULATOR[system] ?? null)
    : "retroarch";

export const CREDENTIAL_EMULATORS: CredentialEmulator[] = [
  "retroarch",
  "pcsx2",
  "ppsspp",
  "dolphin",
];

export const knownExecutableNames = (system: EmulatorSystem) => [
  ...KNOWN_BINARIES[system].windowsNames,
  ...KNOWN_BINARIES[system].linuxNames,
];

export const EMULATOR_PROCESS_NAMES: Record<CredentialEmulator, string[]> = {
  retroarch: ["retroarch.exe", "retroarch"],
  pcsx2: knownExecutableNames("ps2"),
  ppsspp: knownExecutableNames("psp"),
  dolphin: knownExecutableNames("dolphin"),
};

export const absolutePaths = (paths: string[]) =>
  paths.filter((candidate) => path.isAbsolute(candidate));

export const readText = (filePath: string) =>
  fs.promises.readFile(filePath, "utf8").catch(() => null);

export const readTextOrEmptyIfMissing = (filePath: string) =>
  fs.promises
    .readFile(filePath, "utf8")
    .catch((error: NodeJS.ErrnoException) =>
      error.code === "ENOENT" ? "" : null
    );

export const CREDENTIAL_FILE_MODE = 0o600;

export const writeIfChanged = async (
  filePath: string,
  original: string,
  updated: string,
  mode?: number
) => {
  if (updated === original) return;
  await fs.promises.writeFile(filePath, updated, { encoding: "utf8", mode });
};

export const unixTimestamp = () => Math.floor(Date.now() / 1000);

export const DOLPHIN_FLATPAK_CONFIG_DIRECTORY = path.join(
  os.homedir(),
  ".var",
  "app",
  "org.DolphinEmu.dolphin-emu",
  "config",
  "dolphin-emu"
);

export const dolphinConfigDirectoryCandidates = (executablePath: string | null) => {
  const userConfigDirectories = absolutePaths(
    dolphinUserDirectoryCandidates(executablePath ?? "")
  ).map((userDirectory) => path.join(userDirectory, "Config"));

  if (process.platform !== "linux") return userConfigDirectories;

  const xdgConfigHome = process.env.XDG_CONFIG_HOME;
  const xdgConfigDirectory = path.join(
    xdgConfigHome && path.isAbsolute(xdgConfigHome)
      ? xdgConfigHome
      : path.join(os.homedir(), ".config"),
    "dolphin-emu"
  );

  return executablePath?.includes("org.DolphinEmu.dolphin-emu")
    ? [DOLPHIN_FLATPAK_CONFIG_DIRECTORY, ...userConfigDirectories]
    : [
        ...userConfigDirectories,
        xdgConfigDirectory,
        DOLPHIN_FLATPAK_CONFIG_DIRECTORY,
      ];
};

export const resolveDolphinConfig = (executablePath: string | null) => {
  for (const configDirectory of dolphinConfigDirectoryCandidates(
    executablePath
  )) {
    if (fs.existsSync(path.join(configDirectory, "Dolphin.ini"))) {
      return path.join(configDirectory, "RetroAchievements.ini");
    }
  }

  return null;
};

export const RETROARCH_FLATPAK_CONFIG = path.join(
  os.homedir(),
  ".var",
  "app",
  "org.libretro.RetroArch",
  "config",
  "retroarch",
  "retroarch.cfg"
);

export const retroArchCredentialConfigCandidates = (executablePath: string | null) => {
  const candidates = absolutePaths(
    retroArchConfigCandidates(executablePath ?? "")
  );

  return !executablePath && process.platform === "linux"
    ? [...candidates, RETROARCH_FLATPAK_CONFIG]
    : candidates;
};

export const ppssppTokenPath = (configPath: string) =>
  path.join(path.dirname(configPath), "ppsspp_retroachievements.dat");

export const pcsx2SecretsPath = (configPath: string) =>
  path.join(path.dirname(configPath), "secrets.ini");
