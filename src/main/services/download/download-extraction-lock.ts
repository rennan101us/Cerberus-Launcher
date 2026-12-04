const activeExtractions = new Set<string>();

export function reserveDownloadExtraction(gameKey: string) {
  if (activeExtractions.has(gameKey)) return false;
  activeExtractions.add(gameKey);
  return true;
}

export function releaseDownloadExtraction(gameKey: string) {
  activeExtractions.delete(gameKey);
}
