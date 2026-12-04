import type { EmulatorSystem } from "@types";
import { firstBiosDir, resolvePs1BiosDirs, resolvePs2BiosDirs } from "./bios-detection-part-1";

export const resolveInstalledBiosDir = async (
  system: EmulatorSystem,
  executablePath: string | null,
  manualBiosPath: string | null = null
): Promise<string | null> => {
  if (system === "ps1") {
    return firstBiosDir(
      await resolvePs1BiosDirs(executablePath, manualBiosPath),
      "ps1"
    );
  }
  if (system === "ps2") {
    return firstBiosDir(
      await resolvePs2BiosDirs(executablePath, manualBiosPath),
      "ps2"
    );
  }
  return null;
};

export const isPs1BiosInstalled = async (
  executablePath: string | null,
  manualBiosPath: string | null = null
): Promise<boolean> => {
  const dirs = await resolvePs1BiosDirs(executablePath, manualBiosPath);
  return (await firstBiosDir(dirs, "ps1")) !== null;
};

export const isPs2BiosInstalled = async (
  executablePath: string | null,
  manualBiosPath: string | null = null
): Promise<boolean> => {
  const dirs = await resolvePs2BiosDirs(executablePath, manualBiosPath);
  return (await firstBiosDir(dirs, "ps2")) !== null;
};

export const isEmulatorBiosInstalled = async (
  system: EmulatorSystem,
  executablePath: string | null,
  manualBiosPath: string | null = null
): Promise<boolean> => {
  if (system === "ps1") {
    return isPs1BiosInstalled(executablePath, manualBiosPath);
  }
  if (system === "ps2") {
    return isPs2BiosInstalled(executablePath, manualBiosPath);
  }
  return true;
};
