import type { EmulationCloudSave, EmulationSavePlatform, GameArtifact, LibraryGame, MemoryCardSaveRecord } from "@types";
import { useTranslation } from "react-i18next";
import { useBigPictureToast } from "../../../../../hooks";
import { EmulationCloudRestoreModal } from "../../../../../pages/settings/emulation/emulation-cloud-restore-modal";

export const GAME_CLOUD_SETTINGS_PRIMARY_CONTROL_ID =
  "game-cloud-settings-primary-control";

export const GAME_CLOUD_SETTINGS_AUTO_SYNC_ID = "game-cloud-settings-auto-sync";

export interface GameCloudSettingsProps {
  game: LibraryGame;
  automaticCloudSync: boolean;
  onToggleAutomaticCloudSync: (checked: boolean) => void;
}

export function formatDownloadProgress(progress: number): string {
  return `${Math.round(progress * 100)}%`;
}

export const RESTORE_MODAL_REGION_ID = "emu-saves-restore-modal-region";

export const RESTORE_MODAL_ACTIONS_REGION_ID = "emu-saves-restore-modal-actions";

export const RESTORE_MODAL_PICK_BUTTON_ID = "emu-saves-restore-pick-button";

export const RESTORE_MODAL_CONFIRM_BUTTON_ID = "emu-saves-restore-confirm";

export const recordKey = (record: MemoryCardSaveRecord): string =>
  `${record.cardFilePath}::${record.folderName}`;

export const listLocalSaves = (
  platform: EmulationSavePlatform
): Promise<MemoryCardSaveRecord[]> => {
  if (platform === "ps2") {
    return globalThis.window.electron.listPs2MemcardSaves();
  }
  if (platform === "ps1") {
    return globalThis.window.electron.listPs1MemcardSaves();
  }
  return globalThis.window.electron.listLocalEmulationSaves(platform);
};

export function emulationSaveToArtifact(save: EmulationCloudSave): GameArtifact {
  return {
    id: save.id,
    artifactLengthInBytes: save.artifactLengthInBytes,
    downloadOptionTitle: save.fileName,
    createdAt: save.createdAt,
    updatedAt: save.updatedAt,
    hostname: save.hostname ?? "—",
    downloadCount: 0,
    label: save.label ?? undefined,
    isFrozen: false,
  };
}

export function EmulationRestoreModal({
  save,
  platform,
  onClose,
  onRestored,
}: Readonly<{
  save: EmulationCloudSave | null;
  platform: EmulationSavePlatform;
  onClose: () => void;
  onRestored: () => void;
}>) {
  const { t } = useTranslation("settings");
  const { showErrorToast, showSuccessToast } = useBigPictureToast();
  const unformattedKey =
    platform === "ps2"
      ? "cloud_restore_unformatted_ps2"
      : "cloud_restore_unformatted";
  return (
    <EmulationCloudRestoreModal
      save={save}
      platform={platform}
      onClose={onClose}
      onRestored={onRestored}
      onRestoreSuccess={(result) =>
        showSuccessToast(
          t(
            result.reason === "manual-import-required"
              ? "cloud_restore_wii_downloaded"
              : "cloud_restore_success"
          )
        )
      }
      onRestoreError={(reason) =>
        showErrorToast(
          t(reason === "unformatted" ? unformattedKey : "cloud_restore_failed")
        )
      }
      regionId={RESTORE_MODAL_REGION_ID}
      actionsRegionId={RESTORE_MODAL_ACTIONS_REGION_ID}
      pickButtonId={RESTORE_MODAL_PICK_BUTTON_ID}
      confirmButtonId={RESTORE_MODAL_CONFIRM_BUTTON_ID}
    />
  );
}
