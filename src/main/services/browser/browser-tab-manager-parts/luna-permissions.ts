import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

const permissions = new Map([
  ["fullscreen", "fullscreen"],
  ["keyboardLock", "keyboardLock"],
  ["keyboard-lock", "keyboardLock"],
  ["wakeLockScreen", "screenWakeLock"],
  ["screen-wake-lock", "screenWakeLock"],
  ["wake-lock-screen", "screenWakeLock"],
  ["wakeLock", "screenWakeLock"],
  ["pointerLock", "pointerLock"],
]);

const lunaHost = /^luna\.amazon\.(?:com|ca|co\.uk|de|fr|it|es|at|nl|pl|se|com\.be)$/;

export function lunaPermissionKey(
  isCloudGame: boolean,
  pageUrl: string,
  requestingUrl: string,
  permission: string
): string | null {
  const kind = permissions.get(permission);
  if (!isCloudGame || !kind) return null;
  try {
    const page = new URL(pageUrl);
    const requesting = new URL(requestingUrl);
    if (page.protocol === "https:" && !page.port && lunaHost.test(page.hostname) &&
        page.origin === requesting.origin) {
      return `${requesting.origin}|${kind}`;
    }
  } catch {
    // A request without a verified origin follows the browser's ordinary prompt.
  }
  return null;
}

export class LunaPermissionGrants {
  private readonly grants: Set<string>;

  constructor(private readonly filePath: string) {
    let saved: unknown;
    try {
      if (existsSync(filePath)) saved = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      // Ask again if the saved permissions cannot be read.
    }
    this.grants = new Set(Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : []);
  }

  has(key: string): boolean {
    return this.grants.has(key);
  }

  remember(key: string): void {
    if (this.has(key)) return;
    this.grants.add(key);
    const temporaryPath = this.filePath + ".tmp";
    writeFileSync(temporaryPath, JSON.stringify([...this.grants]), { mode: 0o600 });
    renameSync(temporaryPath, this.filePath);
  }
}
