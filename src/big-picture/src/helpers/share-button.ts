export const SHARE_BUTTON_STORAGE_KEY = "cerberus:bp:share-button-index";

export function getCustomShareButtonIndex(): number | null {
  try {
    const raw = globalThis.localStorage?.getItem(SHARE_BUTTON_STORAGE_KEY);
    if (!raw || raw === "auto") return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function setCustomShareButtonIndex(index: number | null): void {
  try {
    if (index === null) {
      globalThis.localStorage?.removeItem(SHARE_BUTTON_STORAGE_KEY);
    } else {
      globalThis.localStorage?.setItem(SHARE_BUTTON_STORAGE_KEY, String(index));
    }
  } catch {
    // ignore
  }
}

export function isShareButtonPressed(
  buttons: readonly { pressed?: boolean; value?: number }[] | undefined,
  customIndex: number | null = getCustomShareButtonIndex()
): boolean {
  if (!buttons) return false;
  const isDown = (idx: number) =>
    Boolean(buttons[idx]?.pressed || (buttons[idx]?.value ?? 0) > 0.5);
  if (customIndex !== null) {
    return isDown(customIndex);
  }
  return isDown(17) || isDown(18);
}

export function shouldShowDownloadSection(
  itemCount: number,
  isDraggingOrGrabbed: boolean
): boolean {
  return itemCount > 0 || isDraggingOrGrabbed;
}
