import { promises as fs } from "node:fs";
import path from "node:path";
import type { Game } from "@types";
import { emulatorSaveFileKey, emulatorRestoreRule, parseRetroArchSaveRawPath, parseRetroArchGameRawPath, retroArchGameRawPath, retroArchStateRelativePath } from "../emulator-provider-identity";
import { discoverRetroArchTargets, isSafeRetroArchFileTarget, retroArchTargetForFile, type RomSaveLocation } from "../retroarch-save-scanner";
import type { EmulatorProvider, EmulatorProviderContext, EmulatorProviderDiscovery } from "../emulator-provider-types";
import { remoteRetroArchStateId, loadRetroArchBindings, reconcileRetroArchStateBindings, saveRetroArchBindings, type RetroArchObservedState } from "../retroarch-state-bindings";
import { hashRetroArchFile as hashFile } from "../retroarch-safe-move";
import { coverage, unresolvedCoverage, retroArchStateMetadataForGame, hash, RETROARCH_STATE_SLOT_SEARCH_LIMIT } from "./retroarch-save-provider-part-1";
import { locationsForGame } from "./retroarch-save-provider-part-2";

export const retroArchSaveProvider: EmulatorProvider = {
  async discover({
    game,
    environmentId,
    variantId,
    remoteFiles = [],
  }: EmulatorProviderContext) {
    const result: EmulatorProviderDiscovery = {
      files: [],
      coverage: [],
      revision: "retroarch-v2",
    };
    let locations: RomSaveLocation[];
    let activeLocation: RomSaveLocation;
    let unresolved: boolean;
    let platform: string;
    try {
      ({ locations, activeLocation, unresolved, platform } =
        await locationsForGame(game));
    } catch {
      result.coverage.push(unresolvedCoverage("retroarch-rom-unresolved"));
      return result;
    }
    const stateMetadata = await retroArchStateMetadataForGame(game);
    const targetsByLocation = await Promise.all(
      [
        activeLocation,
        ...locations.filter(
          (location) => location.romPath !== activeLocation.romPath
        ),
      ].map(async (location) => ({
        location,
        ...(await discoverRetroArchTargets(location, platform)),
      }))
    );
    const seenPhysicalTargets = new Set<string>();
    let complete =
      !unresolved && targetsByLocation.every((item) => item.complete);
    const accepted: Array<{
      location: RomSaveLocation;
      filePath: string;
      directory: string;
      relativePath: string;
      hash: string;
    }> = [];
    const observedStates: RetroArchObservedState[] = [];
    for (const { location, targets } of targetsByLocation) {
      for (const { filePath, directory, relativePath } of targets) {
        if (seenPhysicalTargets.has(filePath)) continue;
        seenPhysicalTargets.add(filePath);
        const stat = await fs.lstat(filePath).catch(() => null);
        if (!stat) continue;
        if (
          !stat.isFile() ||
          stat.isSymbolicLink() ||
          !(await isSafeRetroArchFileTarget(directory, filePath))
        ) {
          complete = false;
          continue;
        }
        const fileHash = await hashFile(filePath);
        accepted.push({
          location,
          filePath,
          directory,
          relativePath,
          hash: fileHash,
        });
        const state = /^state(\.state(?:\d+|\.auto)?)$/.exec(relativePath);
        if (state) {
          observedStates.push({
            path: filePath,
            slot: state[1],
            hash: fileHash,
            romPath: location.romPath,
          });
        }
      }
    }
    const bindings = reconcileRetroArchStateBindings(
      game,
      await loadRetroArchBindings(game),
      observedStates,
      remoteFiles
    );
    await saveRetroArchBindings(game, {
      ...bindings,
      activeRomPath: activeLocation.romPath,
    });
    const bindingByPath = new Map(
      bindings.states.map((binding) => [binding.path, binding])
    );
    const seenFiles = new Map<string, string>();
    for (const item of accepted) {
      const { location, filePath, directory, hash: fileHash } = item;
      let relativePath = item.relativePath;
      const state = /^state(\.state(?:\d+|\.auto)?)$/.exec(relativePath);
      if (state) {
        const binding = bindingByPath.get(path.resolve(filePath));
        if (!binding) {
          complete = false;
          continue;
        }
        relativePath = retroArchStateRelativePath(binding.id);
      } else if (/^state\.state(?:\d+|\.auto)?\.png$/.test(relativePath)) {
        const binding = bindingByPath.get(
          path.resolve(filePath.slice(0, -".png".length))
        );
        if (!binding) {
          complete = false;
          continue;
        }
        relativePath = retroArchStateRelativePath(binding.id, true);
      }
      const identity = `${location.rawPath}:${relativePath}`;
      const previousHash = seenFiles.get(identity);
      if (previousHash) {
        if (previousHash !== fileHash) complete = false;
        continue;
      }
      seenFiles.set(identity, fileHash);
      result.files.push({
        variantId,
        ruleId: hash(JSON.stringify(["emulator", location.rawPath])),
        rawPath: location.rawPath,
        absolutePath: filePath,
        relativePath,
        ...(state && stateMetadata ? { stateMetadata } : {}),
        localBindings: {
          environmentId,
          rootId: hash(JSON.stringify([environmentId, directory])),
          concreteUserSegment: "__default__",
          concretePath: directory,
        },
        confidence: "exact",
        provenance: ["emulator:retroarch"],
      });
    }
    result.coverage.push(
      coverage(retroArchGameRawPath(platform), variantId, complete)
    );
    return result;
  },
  async restoreRules(game: Game, files) {
    let activeLocation: RomSaveLocation;
    try {
      ({ activeLocation } = await locationsForGame(game));
    } catch {
      return new Map();
    }
    const rules = new Map<string, ReturnType<typeof emulatorRestoreRule>>();
    const bindings = await loadRetroArchBindings(game);
    const stateDirectory = activeLocation.stateDirectory;
    const usedSlots = new Set<string>();
    if (stateDirectory) {
      for (const name of await fs.readdir(stateDirectory).catch(() => [])) {
        const stateName = name.endsWith(".png") ? name.slice(0, -4) : name;
        if (!stateName.startsWith(activeLocation.stem)) continue;
        const suffix = stateName.slice(activeLocation.stem.length);
        if (/^\.state(?:\d+|\.auto)?$/.test(suffix)) {
          usedSlots.add(suffix);
        }
      }
    }
    for (const binding of bindings.states) {
      if (
        stateDirectory &&
        path.dirname(binding.path) === stateDirectory &&
        path.basename(binding.path) === `${activeLocation.stem}${binding.slot}`
      ) {
        usedSlots.add(binding.slot);
      }
    }
    const stateTargets = new Map<string, string>();
    const stateFilesById = new Map(
      files
        .filter((file) => !file.relativePath.endsWith(".png"))
        .map((file) => [remoteRetroArchStateId(game, file), file] as const)
        .filter((entry): entry is [string, (typeof files)[number]] =>
          Boolean(entry[0])
        )
    );
    const nextFreeSlot = () => {
      for (
        let number = 0;
        number < RETROARCH_STATE_SLOT_SEARCH_LIMIT;
        number += 1
      ) {
        const slot = number === 0 ? ".state" : `.state${number}`;
        if (!usedSlots.has(slot)) {
          usedSlots.add(slot);
          return slot;
        }
      }
      throw new Error("cloud_save_retroarch_state_slots_exhausted");
    };
    for (const [id, file] of stateFilesById) {
      if (!stateDirectory) continue;
      const known = bindings.states.find((item) => item.id === id);
      const currentTarget =
        known &&
        path.dirname(known.path) === stateDirectory &&
        path.basename(known.path) === `${activeLocation.stem}${known.slot}`
          ? known.path
          : null;
      const slot = currentTarget
        ? known!.slot
        : known &&
            /^\.state(?:\d+|\.auto)?$/.test(known.slot) &&
            !usedSlots.has(known.slot)
          ? known.slot
          : nextFreeSlot();
      usedSlots.add(slot);
      const target =
        currentTarget ??
        path.join(stateDirectory, `${activeLocation.stem}${slot}`);
      stateTargets.set(id, target);
      if (!currentTarget) {
        bindings.states.push({
          id,
          path: target,
          slot,
          hash: file.hash,
        });
      }
    }
    await saveRetroArchBindings(game, bindings);
    for (const file of files) {
      if (
        !parseRetroArchGameRawPath(file.rawPath) &&
        !parseRetroArchSaveRawPath(file.rawPath)
      )
        continue;
      const id = remoteRetroArchStateId(game, file);
      const target = id
        ? stateTargets.has(id) && stateDirectory
          ? {
              directory: stateDirectory,
              filePath:
                stateTargets.get(id)! +
                (file.relativePath.endsWith(".png") ? ".png" : ""),
            }
          : null
        : retroArchTargetForFile(activeLocation, file.relativePath);
      if (!target) continue;
      if (
        !(await isSafeRetroArchFileTarget(target.directory, target.filePath))
      ) {
        continue;
      }
      rules.set(
        emulatorSaveFileKey(file),
        emulatorRestoreRule(file.rawPath, target.filePath, "file")
      );
    }
    return rules;
  },
};
