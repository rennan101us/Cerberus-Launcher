import type { EmulationCloudSave, EmulationSavePlatform, MemcardRestoreErrorReason, MemcardRestoreResult } from "@types";

export const PICK_FILTERS: Record<
  Extract<EmulationSavePlatform, "ps1" | "ps2">,
  { name: string; extensions: string[] }
> = {
  ps1: {
    name: "PS1 Memory Card",
    extensions: ["mcd", "mcr", "mc", "gme", "vgs", "vmp"],
  },
  ps2: { name: "PS2 Memory Card", extensions: ["ps2", "mcd", "mc2"] },
};

export interface EmulationCloudRestoreModalProps {
  save: EmulationCloudSave | null;
  platform: EmulationSavePlatform;
  onClose: () => void;
  onRestored: () => void;
  onRestoreSuccess: (result: MemcardRestoreResult) => void;
  onRestoreError: (reason?: MemcardRestoreErrorReason) => void;
  regionId: string;
  actionsRegionId: string;
  pickButtonId: string;
  confirmButtonId: string;
  modalClassName?: string;
  formatPickedPathLabel?: (path: string) => string;
}
