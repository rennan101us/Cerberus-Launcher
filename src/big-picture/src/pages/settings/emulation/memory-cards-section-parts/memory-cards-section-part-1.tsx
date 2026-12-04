import type { EmulatorConfig, EmulatorSystem, MemcardExportResult, MemcardScanInput, MemoryCardSaveRecord } from "@types";

export interface MemoryCardsSectionProps {
  config: EmulatorConfig;
  upTargetId: string;
  downTargetId: string;
  onUploaded?: () => void;
}

export interface MemoryCardScanSummary {
  cardCount: number;
  saveCount: number;
  matched: number;
  unmatched: number;
}

export interface MemoryCardScanModalProps {
  visible: boolean;
  system: EmulatorSystem;
  input: MemcardScanInput;
  onComplete: (summary: MemoryCardScanSummary) => void;
  onClose: () => void;
}

export interface MemcardApi {
  list: () => Promise<MemoryCardSaveRecord[]>;
  forgetCard: (cardFilePath: string) => Promise<void>;
  exportSave: (
    cardFilePath: string,
    name: string,
    suggestedName: string
  ) => Promise<MemcardExportResult>;
}

export const SCAN_MODAL_REGION_ID = "emulation-memcard-scan-modal-region";

export const SCAN_MODAL_ACTIONS_REGION_ID = "emulation-memcard-scan-modal-actions";

export const SCAN_MODAL_CANCEL_BUTTON_ID = "emulation-memcard-scan-modal-cancel";

export const SCAN_MODAL_CONTINUE_BUTTON_ID = "emulation-memcard-scan-modal-continue";

export const ps2Api: MemcardApi = {
  list: () => globalThis.window.electron.listPs2MemcardSaves(),
  forgetCard: (cardFilePath) =>
    globalThis.window.electron.forgetPs2MemcardCard(cardFilePath),
  exportSave: (cardFilePath, folderName, suggestedName) =>
    globalThis.window.electron.exportPs2Save(
      cardFilePath,
      folderName,
      suggestedName
    ),
};

export const ps1Api: MemcardApi = {
  list: () => globalThis.window.electron.listPs1MemcardSaves(),
  forgetCard: (cardFilePath) =>
    globalThis.window.electron.forgetPs1MemcardCard(cardFilePath),
  exportSave: (cardFilePath, folderName, suggestedName) =>
    globalThis.window.electron.exportPs1Save(
      cardFilePath,
      folderName,
      suggestedName
    ),
};

export const PICK_FILTERS = {
  ps1: {
    name: "PS1 Memory Card",
    extensions: ["mcd", "mcr", "mc", "gme", "vgs", "vmp"],
  },
  ps2: { name: "PS2 Memory Card", extensions: ["ps2", "mcd", "mc2"] },
} as const;

export const saveKey = (save: MemoryCardSaveRecord) =>
  `${save.cardFilePath}::${save.folderName}`;

export function countKey(isPs1: boolean, count: number) {
  if (isPs1) {
    return count === 1
      ? "memcard_blocks_count_one"
      : "memcard_blocks_count_other";
  }

  return count === 1 ? "memcard_files_count_one" : "memcard_files_count_other";
}

export function scanApiFor(system: EmulatorSystem) {
  return system === "ps1"
    ? {
        scan: globalThis.window.electron.scanPs1Memcards,
        cancel: globalThis.window.electron.cancelPs1MemcardScan,
        onProgress: globalThis.window.electron.onPs1MemcardScanProgress,
      }
    : {
        scan: globalThis.window.electron.scanPs2Memcards,
        cancel: globalThis.window.electron.cancelPs2MemcardScan,
        onProgress: globalThis.window.electron.onPs2MemcardScanProgress,
      };
}
