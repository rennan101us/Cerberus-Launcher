import fs from "node:fs/promises";
import path from "node:path";
import { LegendaryManagedRuntimeLayer2 } from "./legendary-managed-runtime-parts/legendary-managed-runtime-layer-2";
import { EpicManagedError } from "./legendary-managed-runtime-parts/legendary-managed-runtime-shared";
export * from "./legendary-managed-runtime-parts/legendary-managed-runtime-shared";

export class LegendaryManagedRuntime extends LegendaryManagedRuntimeLayer2 {
  async stop() {
    for (const controller of this.active.keys()) controller.abort();
    const results = await Promise.allSettled(this.active.values());
    if (
      results.some(
        (item) =>
          item.status === "rejected" && item.reason?.code === "cleanup-failed"
      )
    )
      throw new EpicManagedError("cleanup-failed");
  }

  async cleanupCredentials() {
    for (const name of ["epic-managed", "epic-managed-previews"]) {
      const root = path.join(this.options.userData, name);
      let scopes;
      try {
        const stat = await fs.lstat(root);
        if (!stat.isDirectory() || stat.isSymbolicLink())
          throw new EpicManagedError("invalid-path");
        scopes = await fs.readdir(root, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      for (const scope of scopes) {
        if (!scope.isDirectory() || !/^[a-f0-9]{64}$/.test(scope.name))
          continue;
        const scopeRoot = path.join(root, scope.name);
        const scopeStat = await fs.lstat(scopeRoot);
        if (!scopeStat.isDirectory() || scopeStat.isSymbolicLink())
          throw new EpicManagedError("invalid-path");
        for (const game of await fs.readdir(scopeRoot, {
          withFileTypes: true,
        })) {
          if (game.isDirectory() && /^[a-f0-9]{64}$/.test(game.name)) {
            const directory = path.join(scopeRoot, game.name);
            const stat = await fs.lstat(directory);
            if (!stat.isDirectory() || stat.isSymbolicLink())
              throw new EpicManagedError("invalid-path");
            await this.clearCredentials(directory);
          }
        }
      }
    }
  }
}
