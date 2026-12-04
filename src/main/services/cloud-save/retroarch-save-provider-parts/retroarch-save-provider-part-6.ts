import { promises as fs } from "node:fs";
import path from "node:path";
import { logger } from "@main/services/logger";
import type { Game } from "@types";
import { isSafeRetroArchFileTarget, retroArchTargetForFile } from "../retroarch-save-scanner";
import { loadRetroArchBindings, saveRetroArchBindings } from "../retroarch-state-bindings";
import { copyRetroArchFileVerified as copyVerified, moveRetroArchFileVerified as copyThenRemove, hashRetroArchFile as hashFile, replaceRetroArchBatteryFilesSafely } from "../retroarch-safe-move";
import { locationsForGame } from "./retroarch-save-provider-part-2";
import { listRetroArchLocalBatteryCandidates, archiveDuplicate, retroArchSaveHistoryRoot } from "./retroarch-save-provider-part-5";
import { retroArchSaveProvider } from "./retroarch-save-provider-part-4";
import { hash, RETROARCH_STATE_SLOT_SEARCH_LIMIT } from "./retroarch-save-provider-part-1";

export const materializeRetroArchLocalSaves = async (game: Game) => {
  const { activeLocation } = await locationsForGame(game);
  const batteryCandidates = await listRetroArchLocalBatteryCandidates(game);
  const bindingsBefore = await loadRetroArchBindings(game);
  const batterySignatures = new Set(
    batteryCandidates.map((item) => item.signature)
  );
  if (
    batterySignatures.size > 1 &&
    !batteryCandidates.some(
      (item) => item.signature === bindingsBefore.selectedBatterySignature
    )
  ) {
    throw new Error("cloud_save_retroarch_battery_local_conflict");
  }
  await retroArchSaveProvider.discover({
    game,
    environmentId: "retroarch-materialize",
    variantId: hash(JSON.stringify([game.shop, game.objectId])),
  });
  const bindings = await loadRetroArchBindings(game);
  const stateDirectory = activeLocation.stateDirectory;
  if (!stateDirectory) {
    throw new Error("cloud_save_retroarch_config_unresolved");
  }
  const activeStatePaths = new Set<string>();
  for (const entry of await fs.readdir(stateDirectory).catch(() => [])) {
    const stateName = entry.endsWith(".png") ? entry.slice(0, -4) : entry;
    activeStatePaths.add(path.join(stateDirectory, stateName));
  }
  for (const binding of bindings.states) {
    if (
      path.dirname(binding.path) === stateDirectory &&
      path.basename(binding.path) === `${activeLocation.stem}${binding.slot}`
    ) {
      activeStatePaths.add(binding.path);
    }
  }
  for (const binding of bindings.states) {
    const source = binding.path;
    const sourceStat = await fs.lstat(source).catch(() => null);
    if (!sourceStat?.isFile() || sourceStat.isSymbolicLink()) continue;
    if (
      path.dirname(source) === stateDirectory &&
      path.basename(source) === `${activeLocation.stem}${binding.slot}`
    )
      continue;
    const existingActive = bindings.states.find(
      (other) =>
        other !== binding &&
        other.id === binding.id &&
        activeStatePaths.has(other.path)
    );
    const existingActiveStat = existingActive
      ? await fs.lstat(existingActive.path).catch(() => null)
      : null;
    if (
      existingActive &&
      existingActiveStat?.isFile() &&
      !existingActiveStat.isSymbolicLink() &&
      (await hashFile(existingActive.path)) === (await hashFile(source))
    ) {
      const sourceImage = `${source}.png`;
      const sourceImageStat = await fs.lstat(sourceImage).catch(() => null);
      if (sourceImageStat?.isFile() && !sourceImageStat.isSymbolicLink()) {
        const activeImage = `${existingActive.path}.png`;
        const activeImageStat = await fs.lstat(activeImage).catch(() => null);
        if (
          activeImageStat &&
          (!activeImageStat.isFile() || activeImageStat.isSymbolicLink())
        ) {
          throw new Error("cloud_save_retroarch_unsafe_image");
        }
        if (!activeImageStat) await copyVerified(sourceImage, activeImage);
      }
      await archiveDuplicate(game, source);
      if (sourceImageStat) {
        await archiveDuplicate(game, sourceImage);
      }
      binding.path = existingActive.path;
      binding.slot = existingActive.slot;
      continue;
    }
    let slot = binding.slot;
    let target = path.join(stateDirectory, `${activeLocation.stem}${slot}`);
    if (
      activeStatePaths.has(target) ||
      (await fs.lstat(target).catch(() => null)) ||
      (await fs.lstat(`${target}.png`).catch(() => null))
    ) {
      let found = false;
      for (
        let index = 0;
        index < RETROARCH_STATE_SLOT_SEARCH_LIMIT;
        index += 1
      ) {
        slot = index === 0 ? ".state" : `.state${index}`;
        target = path.join(stateDirectory, `${activeLocation.stem}${slot}`);
        if (
          !activeStatePaths.has(target) &&
          !(await fs.lstat(target).catch(() => null)) &&
          !(await fs.lstat(`${target}.png`).catch(() => null))
        ) {
          found = true;
          break;
        }
      }
      if (!found) throw new Error("cloud_save_retroarch_state_slots_exhausted");
    }
    const sourceImage = `${source}.png`;
    const imageStat = await fs.lstat(sourceImage).catch(() => null);
    if (imageStat && (!imageStat.isFile() || imageStat.isSymbolicLink())) {
      throw new Error("cloud_save_retroarch_unsafe_image");
    }
    const imageExists = Boolean(imageStat);
    if (!(await isSafeRetroArchFileTarget(stateDirectory, target))) {
      throw new Error("cloud_save_retroarch_target_occupied");
    }
    if (imageExists) {
      const imageTarget = `${target}.png`;
      await copyVerified(sourceImage, imageTarget);
    }
    await copyThenRemove(source, target);
    if (imageExists) {
      if ((await hashFile(sourceImage)) !== (await hashFile(`${target}.png`))) {
        throw new Error("cloud_save_retroarch_source_changed");
      }
      await fs.unlink(sourceImage);
    }
    binding.path = target;
    binding.slot = slot;
    activeStatePaths.add(target);
  }
  const commitBindings = () =>
    saveRetroArchBindings(game, {
      ...bindings,
      activeRomPath: activeLocation.romPath,
      selectedBatterySignature: undefined,
      batterySources: batteryCandidates,
      states: bindings.states.filter(
        (item, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.id === item.id && candidate.path === item.path
          ) === index
      ),
    });
  if (batteryCandidates.length > 0) {
    const winner =
      batteryCandidates.find(
        (item) => item.signature === bindingsBefore.selectedBatterySignature
      ) ??
      batteryCandidates.find(
        (item) => item.romPath === activeLocation.romPath
      ) ??
      batteryCandidates[0];
    const winnerPaths = new Set(winner.files.map((file) => file.path));
    const archiveFiles: Array<{ path: string; hash: string }> = [];
    const activePathsToClear = new Set<string>();
    for (const candidate of batteryCandidates) {
      if (candidate === winner) continue;
      for (const file of candidate.files) {
        if (winnerPaths.has(file.path)) continue;
        const activeTarget = retroArchTargetForFile(
          activeLocation,
          file.relativePath
        );
        if (!activeTarget) continue;
        archiveFiles.push({ path: file.path, hash: file.hash });
        if (file.path === activeTarget.filePath)
          activePathsToClear.add(file.path);
      }
    }
    const replacements: Array<{
      source: string;
      target: string;
      hash: string;
    }> = [];
    for (const file of winner.files) {
      const activeTarget = retroArchTargetForFile(
        activeLocation,
        file.relativePath
      );
      if (!activeTarget) continue;
      if (
        !(await isSafeRetroArchFileTarget(
          activeTarget.directory,
          activeTarget.filePath
        ))
      ) {
        throw new Error("cloud_save_retroarch_target_occupied");
      }
      replacements.push({
        source: file.path,
        target: activeTarget.filePath,
        hash: file.hash,
      });
    }
    const { cleanupFailures } = await replaceRetroArchBatteryFilesSafely({
      replacements,
      archiveFiles,
      activePathsToClear: [...activePathsToClear],
      archiveRoot: retroArchSaveHistoryRoot(game),
      commit: commitBindings,
    });
    if (cleanupFailures.length) {
      logger.warn(
        "[Cloud Save] RetroArch battery installed with pending cleanup",
        cleanupFailures
      );
    }
  } else {
    await commitBindings();
  }
};
