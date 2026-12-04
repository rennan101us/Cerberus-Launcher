import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { CloudSavePathContext } from "@types";
import { getPrefixGenerationKey, defaultPrefixGenerationStore, writePrefixMarker, runPrefixGenerationOperation, getPrefixFingerprint, parsePrefixGeneration, CLOUD_SAVE_ENVIRONMENT_MARKER, readPrefixMarker, volatilePrefixGenerations, persistMarker, getPrefixIdentityMode, canonicalizePath } from "./cloud-save-environment-part-1";
import type { PrefixGenerationDependencies, RotatedCloudSavePrefixGeneration, CloudSavePrefixGenerationOverride } from "./cloud-save-environment-part-1";

export const ensurePrefixGeneration = async (
  prefixPath: string,
  dependencies: PrefixGenerationDependencies = {}
) => {
  const key = getPrefixGenerationKey(prefixPath);
  const store = dependencies.store ?? defaultPrefixGenerationStore;
  const markerWriter = dependencies.writeMarker ?? writePrefixMarker;

  return runPrefixGenerationOperation(key, async () => {
    const fingerprint = await getPrefixFingerprint(prefixPath);
    const pending = parsePrefixGeneration(
      await store.get(key).catch(() => undefined)
    );
    let existingMarker: string | null | undefined;
    let ignoreExistingMarker = false;

    if (pending?.kind === "fingerprinted") {
      if (fingerprint && pending.fingerprint === fingerprint) {
        const markerWritten = await markerWriter(
          path.join(prefixPath, CLOUD_SAVE_ENVIRONMENT_MARKER),
          pending.generationId
        );
        if (markerWritten) await store.del(key).catch(() => undefined);
        return {
          generationId: pending.generationId,
          prefixIdentityMode: markerWritten
            ? ("marker" as const)
            : ("local-fallback" as const),
        };
      }
      ignoreExistingMarker = true;
    } else if (pending?.kind === "legacy") {
      existingMarker = await readPrefixMarker(
        path.join(prefixPath, CLOUD_SAVE_ENVIRONMENT_MARKER)
      );
      if (existingMarker === pending.generationId) {
        await store.del(key).catch(() => undefined);
        return {
          generationId: existingMarker,
          prefixIdentityMode: "marker" as const,
        };
      }
      ignoreExistingMarker = true;
    }

    const volatileGeneration = volatilePrefixGenerations.get(key);
    if (volatileGeneration?.fingerprint === fingerprint) {
      const persisted = await persistMarker(
        prefixPath,
        volatileGeneration.generationId,
        dependencies,
        fingerprint
      );
      return {
        generationId: volatileGeneration.generationId,
        prefixIdentityMode: getPrefixIdentityMode(persisted),
      };
    } else if (volatileGeneration) {
      volatilePrefixGenerations.delete(key);
      ignoreExistingMarker = true;
    }

    existingMarker ??= await readPrefixMarker(
      path.join(prefixPath, CLOUD_SAVE_ENVIRONMENT_MARKER)
    );
    if (existingMarker && !ignoreExistingMarker) {
      return {
        generationId: existingMarker,
        prefixIdentityMode: "marker" as const,
      };
    }

    const generationId = randomUUID();
    const persisted = await persistMarker(
      prefixPath,
      generationId,
      dependencies,
      fingerprint
    );
    if (persisted.markerWritten || persisted.storedLocally) {
      return {
        generationId,
        prefixIdentityMode: persisted.markerWritten
          ? ("marker" as const)
          : ("local-fallback" as const),
      };
    }

    return {
      generationId,
      prefixIdentityMode: "session" as const,
    };
  });
};

export const rotateCloudSavePrefixGeneration = async (
  prefixPath: string,
  dependencies: PrefixGenerationDependencies = {}
): Promise<RotatedCloudSavePrefixGeneration> => {
  const canonicalPrefixPath =
    (await canonicalizePath(prefixPath)) ?? path.resolve(prefixPath);
  const key = getPrefixGenerationKey(canonicalPrefixPath);

  return runPrefixGenerationOperation(key, async () => {
    const generationId = randomUUID();
    const persisted = await persistMarker(
      canonicalPrefixPath,
      generationId,
      dependencies
    );
    const durable = persisted.markerWritten || persisted.storedLocally;
    return {
      generationId,
      prefixIdentityMode: getPrefixIdentityMode(persisted),
      durable,
    };
  });
};

export const getFilesystemPrefixGeneration = async (prefixPath: string) => {
  try {
    const stat = await fs.promises.stat(prefixPath);
    return `fs:${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
  } catch {
    return "missing";
  }
};

export const getPrefixGeneration = async (
  prefixPath: string,
  prefixIsValid: boolean,
  override?: CloudSavePrefixGenerationOverride,
  dependencies?: PrefixGenerationDependencies
) => {
  if (override) {
    return {
      value: `marker:${override.generationId}`,
      mode: override.prefixIdentityMode,
    };
  }

  if (prefixIsValid) {
    const generation = await ensurePrefixGeneration(prefixPath, dependencies);
    if (generation) {
      return {
        value: `marker:${generation.generationId}`,
        mode: generation.prefixIdentityMode,
      };
    }
  }

  return {
    value: await getFilesystemPrefixGeneration(prefixPath),
    mode: "filesystem" as const,
  };
};

export interface ResolveCloudSaveEnvironmentOptions {
  winePrefixIsValid?: boolean;
  prefixGenerationOverride?: CloudSavePrefixGenerationOverride;
  prefixGenerationDependencies?: PrefixGenerationDependencies;
}

export const resolveCloudSaveEnvironment = async (
  input: CloudSavePathContext,
  options: ResolveCloudSaveEnvironmentOptions = {}
) => {
  const executablePath = await canonicalizePath(input.executablePath);
  const executableDirectory = executablePath
    ? path.dirname(executablePath)
    : null;
  const winePrefixPath = await canonicalizePath(input.winePrefixPath);
  const canonicalContext: CloudSavePathContext = {
    ...input,
    homeDir: (await canonicalizePath(input.homeDir)) ?? input.homeDir,
    documentsDir:
      (await canonicalizePath(input.documentsDir)) ?? input.documentsDir,
    appDataDir: (await canonicalizePath(input.appDataDir)) ?? input.appDataDir,
    executablePath: executablePath ?? undefined,
    winePrefixPath: winePrefixPath ?? undefined,
    steamPath: (await canonicalizePath(input.steamPath)) ?? input.steamPath,
  };
  const prefixGeneration = winePrefixPath
    ? await getPrefixGeneration(
        winePrefixPath,
        options.winePrefixIsValid === true,
        options.prefixGenerationOverride,
        options.prefixGenerationDependencies
      )
    : null;
  const identity = JSON.stringify({
    version: 2,
    platform: canonicalContext.platform,
    homeDir: canonicalContext.homeDir,
    documentsDir: canonicalContext.documentsDir ?? null,
    appDataDir: canonicalContext.appDataDir ?? null,
    executableDirectory,
    winePrefixPath,
    prefixGeneration: prefixGeneration?.value ?? null,
    steamPath: canonicalContext.steamPath ?? null,
  });

  return {
    environmentId: createHash("sha256").update(identity).digest("hex"),
    pathContext: canonicalContext,
    prefixIdentityMode: prefixGeneration?.mode ?? ("filesystem" as const),
  };
};
