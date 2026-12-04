export function isMacPlatform(): boolean {
  if (typeof window !== "undefined" && window.electron?.platform) {
    return window.electron.platform === "darwin";
  }
  if (typeof navigator !== "undefined") {
    return /mac/i.test(navigator.platform || navigator.userAgent);
  }
  return false;
}

export function getPrimaryModLabel(): string {
  return isMacPlatform() ? "⌘" : "Ctrl";
}

export function isPrimaryModEvent(event: KeyboardEvent): boolean {
  return event.metaKey || event.ctrlKey;
}

export function formatModShortcut(key: string): string {
  return `${getPrimaryModLabel()}+${key}`;
}
