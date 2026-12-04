import { promises as fs } from "node:fs";
import path from "node:path";
import type { CloudSaveSyncAnchor, Game } from "@types";
import { hashRomFile } from "../../retroarch/rom-hash";
import { emulatorSaveFileKey, parseRetroArchSaveRawPath } from "../emulator-provider-identity";
import { isSafeRetroArchFileTarget, retroArchTargetForFile } from "../retroarch-save-scanner";
import { legacyRetroArchStateId, loadRetroArchBindings, saveRetroArchBindings } from "../retroarch-state-bindings";
import { hashRetroArchFile as hashFile } from "../retroarch-safe-move";
import { locationsForGame } from "./retroarch-save-provider-part-2";

export const seedRetroArchBindingsFromLegacyAnchor = async (
  game: Game,
  anchor: CloudSaveSyncAnchor | null,
  stateIdByLegacyKey: ReadonlyMap<string, string>
) => {
  if (!anchor || stateIdByLegacyKey.size === 0) return;
  const { locations, platform } = await locationsForGame(game);
  const bindings = await loadRetroArchBindings(game);
  const boundPaths = new Set(
    bindings.states.map((state) => path.resolve(state.path))
  );
  let changed = false;
  for (const location of locations) {
    const romHash = await hashRomFile(location.romPath, platform);
    if (!romHash) continue;
    for (const entry of anchor.entries) {
      const oldPath = parseRetroArchSaveRawPath(entry.rawPath);
      if (
        oldPath?.platform !== platform ||
        oldPath.romHash !== romHash ||
        !/^state\.state(?:\d+|\.auto)?$/.test(entry.relativePath)
      )
        continue;
      const target = retroArchTargetForFile(location, entry.relativePath);
      if (
        !target ||
        boundPaths.has(path.resolve(target.filePath)) ||
        !(await isSafeRetroArchFileTarget(target.directory, target.filePath))
      )
        continue;
      const stat = await fs.lstat(target.filePath).catch(() => null);
      if (!stat?.isFile() || stat.isSymbolicLink()) continue;
      const id =
        stateIdByLegacyKey.get(emulatorSaveFileKey(entry)) ??
        legacyRetroArchStateId(game, entry);
      bindings.states.push({
        id,
        path: path.resolve(target.filePath),
        slot: entry.relativePath.slice("state".length),
        hash: await hashFile(target.filePath),
      });
      boundPaths.add(path.resolve(target.filePath));
      changed = true;
    }
  }
  if (changed) await saveRetroArchBindings(game, bindings);
};
