import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { UserLocationCoverage } from "@types";
import { parseParamSfoValue } from "../../emulators/param-sfo.js";
import { rpcs3SaveRawPath, safeRelativeSegments } from "../emulator-provider-identity.js";
import type { EmulatorProviderContext, EmulatorProviderDiscovery } from "../emulator-provider-types";
import { rpcs3SlotBelongsToTitle, rpcs3TitleIdsForGame } from "../rpcs3-save-layout.js";
import { rpcs3SavedataTitleIdsForGame } from "../rpcs3-title-ids.js";

export const PROFILE_ID = /^\d{8}$/;

export const SAVESTATE_SUFFIX = /\.SAVESTAT(?:\.zst|\.gz)?$/;

export const RPCS3_SAVESTATE_SIZE_THRESHOLD_BYTES = 1024;

export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export const listSafeFiles = async (root: string) => {
  const files: string[] = [];
  const stack = [root];
  let complete = true;
  while (stack.length) {
    const current = stack.pop()!;
    let entries: Dirent[];
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      complete = false;
      continue;
    }
    for (const entry of entries) {
      const target = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        complete = false;
      } else if (entry.isDirectory()) {
        stack.push(target);
      } else if (entry.isFile()) {
        files.push(target);
      }
    }
  }
  return { files, complete };
};

export const coverage = (
  rawPath: string,
  variantId: string,
  complete: boolean
): UserLocationCoverage => ({
  candidateId: hash(rawPath),
  ruleId: hash(JSON.stringify(["emulator", rawPath])),
  variantId,
  rawPath,
  selectedRoot: true,
  authority: "exact",
  outcome: complete ? "scanned" : "partial",
  enumeratedCompletely: complete,
  warningCodes: complete ? [] : ["emulator-location-partial"],
});

export const missingCoverage = (
  rawPath: string,
  variantId: string
): UserLocationCoverage => ({
  ...coverage(rawPath, variantId, true),
  selectedRoot: false,
  outcome: "confirmed-missing",
});

export const unresolvedCoverage = (reason: string): UserLocationCoverage => ({
  candidateId: hash(reason),
  ruleId: hash("emulator:rpcs3"),
  rawPath: "<emulator>/rpcs3/unresolved",
  selectedRoot: false,
  authority: "inferred",
  outcome: "unresolved",
  enumeratedCompletely: false,
  warningCodes: [reason],
});

export const scanRpcs3SaveRoot = async (
  { game, environmentId, variantId, savedataTitleIds }: EmulatorProviderContext,
  homeRoot: string
): Promise<EmulatorProviderDiscovery> => {
  const result: EmulatorProviderDiscovery = {
    files: [],
    coverage: [],
    revision: "rpcs3-v4",
  };
  const titleIds = rpcs3TitleIdsForGame(game).length
    ? (savedataTitleIds ?? rpcs3SavedataTitleIdsForGame(game))
    : [];
  if (!titleIds.length) {
    result.coverage.push(unresolvedCoverage("rpcs3-title-id-unresolved"));
    return result;
  }
  const profiles = await fs
    .readdir(homeRoot, { withFileTypes: true })
    .catch(() => null);
  if (!profiles) {
    result.coverage.push(unresolvedCoverage("rpcs3-profiles-unresolved"));
    return result;
  }
  const profileEntries = profiles.filter((profile) =>
    PROFILE_ID.test(profile.name)
  );
  if (!profileEntries.length) {
    result.coverage.push(unresolvedCoverage("rpcs3-profiles-missing"));
    return result;
  }
  for (const profile of profileEntries) {
    if (!profile.isDirectory() || profile.isSymbolicLink()) {
      for (const titleId of titleIds) {
        result.coverage.push(
          coverage(rpcs3SaveRawPath(titleId, profile.name), variantId, false)
        );
      }
      continue;
    }
    const saveRoot = path.join(homeRoot, profile.name, "savedata");
    const slots = await fs
      .readdir(saveRoot, { withFileTypes: true })
      .catch(() => null);
    if (!slots) {
      for (const titleId of titleIds) {
        result.coverage.push(
          coverage(rpcs3SaveRawPath(titleId, profile.name), variantId, false)
        );
      }
      continue;
    }
    for (const titleId of titleIds) {
      const rawPath = rpcs3SaveRawPath(titleId, profile.name);
      let complete = true;
      for (const slot of slots) {
        if (!rpcs3SlotBelongsToTitle(slot.name, titleId)) continue;
        if (!slot.isDirectory() || slot.isSymbolicLink()) {
          complete = false;
          continue;
        }
        const slotRoot = path.join(saveRoot, slot.name);
        const sfoPath = path.join(slotRoot, "PARAM.SFO");
        const sfo = await fs.readFile(sfoPath).catch(() => null);
        const savedataDirectory = sfo
          ? parseParamSfoValue(sfo, "SAVEDATA_DIRECTORY")
          : null;
        if (sfo && !savedataDirectory) {
          complete = false;
          continue;
        }
        if (
          savedataDirectory &&
          savedataDirectory.replace(/[^A-Za-z0-9]/g, "").toUpperCase() !==
            slot.name.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
        ) {
          complete = false;
          continue;
        }
        const scanned = await listSafeFiles(slotRoot);
        complete &&= scanned.complete;
        for (const absolutePath of scanned.files) {
          const relativePath = path
            .relative(saveRoot, absolutePath)
            .split(path.sep)
            .join("/");
          if (!safeRelativeSegments(relativePath)) {
            complete = false;
            continue;
          }
          result.files.push({
            variantId,
            ruleId: hash(JSON.stringify(["emulator", rawPath])),
            rawPath,
            absolutePath,
            relativePath,
            localBindings: {
              environmentId,
              rootId: hash(JSON.stringify([environmentId, saveRoot])),
              concreteUserSegment: profile.name,
              concretePath: saveRoot,
            },
            confidence: "exact",
            provenance: ["emulator:rpcs3"],
          });
        }
      }
      result.coverage.push(coverage(rawPath, variantId, complete));
    }
  }
  return result;
};
