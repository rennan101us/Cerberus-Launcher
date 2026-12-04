interface TabSelection {
  id: string;
  isCloudGame?: boolean;
}

export function tabAfterClose(
  activeTabId: string | null,
  closed: TabSelection,
  remaining: readonly TabSelection[]
): string | null {
  if (closed.isCloudGame) {
    const lastCloudGame = remaining.findLast((tab) => tab.isCloudGame);
    if (!lastCloudGame) return null;
    if (activeTabId === closed.id) return lastCloudGame.id;
  }

  return activeTabId === closed.id ? remaining.at(-1)?.id ?? null : activeTabId;
}
