export const BROWSER_TOOLBAR_STATIC_IDS = [
  "bp-browser-url-input",
  "bp-browser-back-btn",
  "bp-browser-forward-btn",
  "bp-browser-reload-btn",
  "bp-browser-direct-input-btn",
  "bp-browser-adblock-btn",
  "bp-browser-translate-btn",
  "bp-browser-close-tab-btn",
] as const;

export function buildToolbarRing(tabIds: readonly string[], showMusic = false): string[] {
  return [
    ...tabIds.map((id) => `bp-browser-tab-${id}`),
    "bp-browser-home-btn",
    ...(showMusic ? ["bp-browser-music-btn"] : []),
    "bp-browser-new-tab-btn",
    ...BROWSER_TOOLBAR_STATIC_IDS.slice(0, -1),
    "bp-browser-open-system-oauth-btn",
    BROWSER_TOOLBAR_STATIC_IDS[BROWSER_TOOLBAR_STATIC_IDS.length - 1],
  ];
}

/**
 * Returns the next focus id in the circular ring. When `currentId` is not in
 * the ring (page focused), RB starts at the active tab and LB at the last item.
 */
export function getNextToolbarId(
  ring: readonly string[],
  currentId: string | null,
  activeTabId: string | null,
  delta: 1 | -1
): string | null {
  if (ring.length === 0) return null;
  const idx = currentId ? ring.indexOf(currentId) : -1;
  if (idx < 0) {
    if (delta === 1) {
      const active = activeTabId ? `bp-browser-tab-${activeTabId}` : null;
      return active && ring.includes(active) ? active : ring[0];
    }
    return ring[ring.length - 1];
  }
  return ring[(idx + delta + ring.length) % ring.length];
}
