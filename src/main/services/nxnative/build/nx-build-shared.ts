import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { checkAndroidProfileSupport, isInvalidPortSourcePath, prepareStagingWorkspace, sanitizeOutputAppName } from "../nx-build-helpers";

export const execFileAsync = promisify(execFile);

export {
  checkAndroidProfileSupport,
  isInvalidPortSourcePath,
  prepareStagingWorkspace,
  sanitizeOutputAppName,
};

export const KNOWN_SHADER_COUNTS: Record<string, number> = {
  "0400A3A01EE4C000": 131090, // Pokémon Pokopia
  "040032B023CA4000": 23432, // Orbitals (Deluxe Edition, Switch 2)
  "040004F027560000": 23432, // Orbitals (Standard, Switch 2)
  "040074A01BF12000": 22852, // Donkey Kong Bananza
  "0100F2C0115B6000": 25120, // Zelda TotK
  "01007EF00011E000": 22040, // Zelda BotW
  "010074600E9C0000": 18500, // Xenoblade Chronicles 3
  "0100000000010000": 4820, // Super Mario Odyssey
  "010093801237C000": 1240, // Metroid Dread
  "01006BB00C6F0000": 3900, // Luigi's Mansion 3
  "0100A9D01C446000": 3200, // Mario Wonder
};
