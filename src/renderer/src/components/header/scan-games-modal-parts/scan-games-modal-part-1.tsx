export type ScanMode = "automatic" | "manual";

export interface FoundGame {
  title: string;
  executablePath: string;
  iconUrl: string | null;
}

export interface AmbiguousChoice {
  objectId: string;
  title: string;
  iconUrl: string | null;
}

export interface AmbiguousMatch {
  executablePath: string;
  choices: AmbiguousChoice[];
}

export interface ScanResult {
  linkedGames: FoundGame[];
  addedGames: FoundGame[];
  ambiguousMatches: AmbiguousMatch[];
  total: number;
}

export interface ScanGamesModalProps {
  visible: boolean;
  onClose: () => void;
  isScanning: boolean;
  scanResult: ScanResult | null;
  onStartScan: (
    additionalDirectories: string[],
    includeDefaultDirectories: boolean,
    addGamesToLibrary: boolean
  ) => void;
  onCancelScan: () => void;
  onClearResult: () => void;
}

export const resolveResultSummary = (
  addedCount: number,
  linkedCount: number,
  addedText: string,
  linkedText: string,
  combinedText: string
) => {
  if (addedCount === 0) return linkedText;
  if (linkedCount === 0) return addedText;

  return combinedText;
};
