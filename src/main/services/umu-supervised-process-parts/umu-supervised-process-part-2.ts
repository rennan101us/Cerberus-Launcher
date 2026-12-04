import fs from "node:fs/promises";
import path from "node:path";
import { processSnapshots } from "./umu-supervised-process-part-1";
import type { ProcessFilesystem } from "./umu-supervised-process-part-1";

export async function inspectLinuxPrefixProcesses(
  prefix: string,
  filesystem: ProcessFilesystem = fs,
  known = new Map<number, string>()
) {
  const canonical = await filesystem
    .realpath(prefix)
    .catch(() => path.posix.resolve(prefix));
  const snapshots = await processSnapshots(filesystem);
  const byPid = new Map(snapshots.map((snapshot) => [snapshot.pid, snapshot]));
  for (const [pid, startTime] of known) {
    const snapshot = byPid.get(pid);
    if (
      !snapshot ||
      (snapshot.identity && snapshot.identity.startTime !== startTime)
    )
      known.delete(pid);
  }
  const results = await Promise.all(
    snapshots.map(async (snapshot) => {
      if (known.has(snapshot.pid)) return true;
      if (!snapshot.environment) return false;
      for (const variable of snapshot.environment) {
        const match = /^(WINEPREFIX|STEAM_COMPAT_DATA_PATH)=(.+)$/.exec(
          variable
        );
        if (!match || !path.posix.isAbsolute(match[2])) continue;
        const configured = match[2];
        const paths =
          match[1] === "STEAM_COMPAT_DATA_PATH"
            ? [configured, path.posix.join(configured, "pfx")]
            : [configured];
        for (const possible of paths) {
          let matches = path.posix.normalize(possible) === canonical;
          if (!matches) {
            try {
              matches = (await filesystem.realpath(possible)) === canonical;
            } catch {
              // An inaccessible foreign path cannot occupy every prefix.
            }
          }
          if (matches) {
            if (snapshot.identity)
              known.set(snapshot.pid, snapshot.identity.startTime);
            return true;
          }
        }
      }
      return false;
    })
  );
  return results.some(Boolean);
}
