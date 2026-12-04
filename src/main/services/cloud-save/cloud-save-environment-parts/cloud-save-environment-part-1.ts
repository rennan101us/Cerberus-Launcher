import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const CLOUD_SAVE_ENVIRONMENT_MARKER = ".hydra-cloud-save-environment-id";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PrefixIdentityMode =
  | "marker"
  | "local-fallback"
  | "filesystem"
  | "session";

export interface PrefixGenerationStore {
  get(key: string): Promise<string | undefined>;
  put(key: string, value: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

export interface PrefixGenerationDependencies {
  store?: PrefixGenerationStore;
  writeMarker?: (markerPath: string, marker: string) => Promise<boolean>;
}

export interface CloudSavePrefixGenerationOverride {
  generationId: string;
  prefixIdentityMode: PrefixIdentityMode;
}

export interface RotatedCloudSavePrefixGeneration
  extends CloudSavePrefixGenerationOverride {
  durable: boolean;
}

export interface PrefixGenerationRecord {
  generationId: string;
  fingerprint: string | null;
}

export const prefixGenerationQueues = new Map<string, Promise<void>>();

export const volatilePrefixGenerations = new Map<string, PrefixGenerationRecord>();

export const canonicalizePath = async (value?: string) => {
  if (!value) return null;

  return fs.promises.realpath(value).catch(() => path.resolve(value));
};

export const readPrefixMarker = async (markerPath: string) => {
  const value = await fs.promises
    .readFile(markerPath, "utf8")
    .catch(() => null);
  const marker = value?.trim() ?? "";
  return UUID_PATTERN.test(marker) ? marker.toLowerCase() : null;
};

export const writePrefixMarker = async (markerPath: string, marker: string) => {
  const temporaryPath = `${markerPath}.${marker}.tmp`;

  try {
    const handle = await fs.promises.open(temporaryPath, "wx", 0o600);
    try {
      await handle.writeFile(`${marker}\n`, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.promises.rename(temporaryPath, markerPath);
    return true;
  } catch {
    await fs.promises.unlink(temporaryPath).catch(() => undefined);
    return false;
  }
};

export const getPrefixGenerationKey = (prefixPath: string) =>
  createHash("sha256").update(prefixPath).digest("hex");

export const getFileIdentity = async (value: string) => {
  try {
    const stat = await fs.promises.stat(value);
    return `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
  } catch {
    return null;
  }
};

export const getPrefixFingerprint = async (prefixPath: string) => {
  const [prefixIdentity, driveIdentity] = await Promise.all([
    getFileIdentity(prefixPath),
    getFileIdentity(path.join(prefixPath, "drive_c")),
  ]);
  if (!prefixIdentity) return null;
  return `prefix:${prefixIdentity}|drive_c:${driveIdentity ?? "missing"}`;
};

export const serializePrefixGeneration = (record: PrefixGenerationRecord) =>
  JSON.stringify(record);

export const parsePrefixGeneration = (value?: string) => {
  if (!value) return null;
  if (UUID_PATTERN.test(value)) {
    return {
      kind: "legacy" as const,
      generationId: value.toLowerCase(),
    };
  }

  try {
    const record = JSON.parse(value) as Partial<PrefixGenerationRecord>;
    if (
      typeof record.generationId === "string" &&
      UUID_PATTERN.test(record.generationId) &&
      typeof record.fingerprint === "string" &&
      record.fingerprint.length > 0
    ) {
      return {
        kind: "fingerprinted" as const,
        generationId: record.generationId.toLowerCase(),
        fingerprint: record.fingerprint,
      };
    }
  } catch {
    return null;
  }

  return null;
};

export const defaultPrefixGenerationStore: PrefixGenerationStore = {
  get: async (key) => {
    const { cloudSavePrefixGenerationsSublevel } = await import("@main/level");
    return cloudSavePrefixGenerationsSublevel.get(key);
  },
  put: async (key, value) => {
    const { cloudSavePrefixGenerationsSublevel } = await import("@main/level");
    return cloudSavePrefixGenerationsSublevel.put(key, value);
  },
  del: async (key) => {
    const { cloudSavePrefixGenerationsSublevel } = await import("@main/level");
    return cloudSavePrefixGenerationsSublevel.del(key);
  },
};

export const runPrefixGenerationOperation = async <T>(
  key: string,
  operation: () => Promise<T>
) => {
  const previous = prefixGenerationQueues.get(key) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  const tail = current.then(
    () => undefined,
    () => undefined
  );
  prefixGenerationQueues.set(key, tail);

  try {
    return await current;
  } finally {
    if (prefixGenerationQueues.get(key) === tail) {
      prefixGenerationQueues.delete(key);
    }
  }
};

export const resolvePrefixFingerprint = async (
  prefixPath: string,
  fingerprint?: string | null
) => {
  if (fingerprint !== undefined) return fingerprint;
  return getPrefixFingerprint(prefixPath);
};

export const persistMarker = async (
  prefixPath: string,
  marker: string,
  dependencies: PrefixGenerationDependencies = {},
  fingerprint?: string | null
) => {
  const key = getPrefixGenerationKey(prefixPath);
  const store = dependencies.store ?? defaultPrefixGenerationStore;
  const markerWriter = dependencies.writeMarker ?? writePrefixMarker;
  const currentFingerprint = await resolvePrefixFingerprint(
    prefixPath,
    fingerprint
  );
  let storedLocally = false;

  if (currentFingerprint) {
    try {
      await store.put(
        key,
        serializePrefixGeneration({
          generationId: marker,
          fingerprint: currentFingerprint,
        })
      );
      storedLocally = true;
    } catch {
      storedLocally = false;
    }
  }

  const markerWritten = await markerWriter(
    path.join(prefixPath, CLOUD_SAVE_ENVIRONMENT_MARKER),
    marker
  );
  if (markerWritten) {
    await store.del(key).catch(() => undefined);
  }
  if (markerWritten || storedLocally) {
    volatilePrefixGenerations.delete(key);
  } else {
    volatilePrefixGenerations.set(key, {
      generationId: marker,
      fingerprint: currentFingerprint,
    });
  }

  return { markerWritten, storedLocally };
};

export const getPrefixIdentityMode = ({
  markerWritten,
  storedLocally,
}: {
  markerWritten: boolean;
  storedLocally: boolean;
}) => {
  if (markerWritten) return "marker" as const;
  if (storedLocally) return "local-fallback" as const;
  return "session" as const;
};
