import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { SystemPath } from "@main/services/system-path";
import type { Game } from "@types";
import { retroArchBatterySuffixes, RETROARCH_LEGACY_EXTRA_SUFFIXES } from "../retroarch-save-config";
import { isSafeRetroArchFileTarget, retroArchTargetForFile } from "../retroarch-save-scanner";
import { loadRetroArchBindings, saveRetroArchBindings } from "../retroarch-state-bindings";
import { moveRetroArchFileVerified as copyThenRemove, hashRetroArchFile as hashFile } from "../retroarch-safe-move";
import { dedupeRetroArchBatteryCandidates } from "../retroarch-battery-policy";
import { hash } from "./retroarch-save-provider-part-1";
import { locationsForGame } from "./retroarch-save-provider-part-2";
import { retroArchSaveProvider } from "./retroarch-save-provider-part-4";

export const retroArchSaveHistoryRoot = (game: Game) => {
  const userData = SystemPath.getPath("userData");
  if (!path.isAbsolute(userData)) {
    throw new Error("cloud_save_retroarch_archive_unavailable");
  }
  return path.join(
    userData,
    "retroarch-save-history",
    hash(JSON.stringify([game.shop, game.objectId]))
  );
};

export const archiveDuplicate = async (game: Game, filePath: string) => {
  const root = retroArchSaveHistoryRoot(game);
  await copyThenRemove(
    filePath,
    path.join(root, `${randomUUID()}-${path.basename(filePath)}`)
  );
};

export const listRetroArchLocalBatteryCandidates = async (game: Game) => {
  const { locations, activeLocation, platform } = await locationsForGame(game);
  const auxiliaryNames = [
    ...retroArchBatterySuffixes(platform).map((suffix) => `battery${suffix}`),
    ...RETROARCH_LEGACY_EXTRA_SUFFIXES.map((suffix) => `battery${suffix}`),
    "transfer-pak.sav",
  ];
  const candidates = await Promise.all(
    [
      activeLocation,
      ...locations.filter((item) => item.romPath !== activeLocation.romPath),
    ].map(async (location) => {
      const files = (
        await Promise.all(
          auxiliaryNames.map(async (relativePath) => {
            const target = retroArchTargetForFile(location, relativePath);
            const stat = target
              ? await fs.lstat(target.filePath).catch(() => null)
              : null;
            return target &&
              stat?.isFile() &&
              !stat.isSymbolicLink() &&
              (await isSafeRetroArchFileTarget(
                target.directory,
                target.filePath
              ))
              ? {
                  relativePath,
                  path: target.filePath,
                  hash: await hashFile(target.filePath),
                  lastModifiedAt: stat.mtime.toISOString(),
                }
              : null;
          })
        )
      ).filter((file): file is NonNullable<typeof file> => file !== null);
      return files.length
        ? {
            romPath: location.romPath,
            files,
            signature: hash(
              JSON.stringify(
                files.map((file) => [file.relativePath, file.hash]).sort()
              )
            ),
          }
        : null;
    })
  );
  const present = candidates.filter(
    (candidate): candidate is NonNullable<typeof candidate> =>
      candidate !== null
  );
  const bindings = await loadRetroArchBindings(game);
  const stored = await Promise.all(
    (bindings.batterySources ?? []).map(async (candidate) => {
      const files = (
        await Promise.all(
          candidate.files.map(async (file) => {
            const stat = await fs.lstat(file.path).catch(() => null);
            if (
              !stat?.isFile() ||
              stat.isSymbolicLink() ||
              !(await isSafeRetroArchFileTarget(
                path.dirname(file.path),
                file.path
              ))
            ) {
              return null;
            }
            const currentHash = await hashFile(file.path);
            if (currentHash !== file.hash) return null;
            return {
              ...file,
              hash: currentHash,
              lastModifiedAt: stat.mtime.toISOString(),
            };
          })
        )
      ).filter((file): file is NonNullable<typeof file> => file !== null);
      return files.length
        ? {
            romPath: candidate.romPath,
            files,
            signature: hash(
              JSON.stringify(
                files.map((file) => [file.relativePath, file.hash]).sort()
              )
            ),
          }
        : null;
    })
  );
  return dedupeRetroArchBatteryCandidates([
    ...present,
    ...stored.filter((item): item is NonNullable<typeof item> => item !== null),
  ]);
};

export const captureRetroArchSavesBeforeRomChange = async (game: Game) => {
  await retroArchSaveProvider.discover({
    game,
    environmentId: "retroarch-rom-change",
    variantId: hash(JSON.stringify([game.shop, game.objectId])),
  });
  const batterySources = await listRetroArchLocalBatteryCandidates(game);
  const bindings = await loadRetroArchBindings(game);
  await saveRetroArchBindings(game, { ...bindings, batterySources });
};

export const selectRetroArchLocalBattery = async (
  game: Game,
  romPath: string,
  signature: string
) => {
  const candidates = await listRetroArchLocalBatteryCandidates(game);
  if (
    !candidates.some(
      (candidate) =>
        candidate.romPath === romPath && candidate.signature === signature
    )
  ) {
    throw new Error("cloud_save_retroarch_battery_selection_stale");
  }
  const bindings = await loadRetroArchBindings(game);
  await saveRetroArchBindings(game, {
    ...bindings,
    selectedBatterySignature: signature,
  });
};
