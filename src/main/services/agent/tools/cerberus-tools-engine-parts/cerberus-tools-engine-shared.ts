export interface LibraryInventorySummary {
  installedGames: Array<{ title: string; shop: string; id: string; exePath?: string }>;
  downloadingGames: Array<{ title: string; progress: number; status: string }>;
  libraryGames: Array<{ title: string; shop: string; id: string }>;
  summaryText: string;
}
