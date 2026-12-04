import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckboxField, ConfirmationModal } from "@renderer/components";
import { useLibrary } from "@renderer/hooks";
import { isClassicsGameForEmulator } from "@shared";
import type { DetailRemoveModalsProps } from "./emulation-detail-sections-part-2";

export function DetailRemoveModals({
  emulatorName,
  removeTarget,
  folderToRemove,
  removeEmulatorOpen,
  busy,
  onConfirmRemoveFolder,
  onCloseRemoveFolder,
  onConfirmRemoveEmulator,
  onCloseRemoveEmulator,
}: Readonly<DetailRemoveModalsProps>) {
  const { t } = useTranslation("settings");
  const { downloadLibrary } = useLibrary();
  const [removeGames, setRemoveGames] = useState(false);

  const emulatorGamesCount = useMemo(
    () =>
      downloadLibrary.filter((game) =>
        isClassicsGameForEmulator(game, removeTarget)
      ).length,
    [downloadLibrary, removeTarget]
  );

  useEffect(() => {
    if (removeEmulatorOpen) setRemoveGames(false);
  }, [removeEmulatorOpen]);

  return (
    <>
      <ConfirmationModal
        visible={folderToRemove !== null}
        title={t("remove_rom_folder_title")}
        descriptionText={t("remove_rom_folder_description", {
          path: folderToRemove?.path ?? "",
        })}
        confirmButtonLabel={t("remove")}
        cancelButtonLabel={t("cancel_remove")}
        onConfirm={onConfirmRemoveFolder}
        onClose={onCloseRemoveFolder}
        buttonsIsDisabled={busy}
      />

      <ConfirmationModal
        visible={removeEmulatorOpen}
        title={t("remove_emulator_title", { name: emulatorName })}
        descriptionText={t("remove_emulator_description", {
          name: emulatorName,
        })}
        confirmButtonLabel={busy ? t("remove_emulator_removing") : t("remove")}
        cancelButtonLabel={t("cancel_remove")}
        onConfirm={() =>
          onConfirmRemoveEmulator(removeGames ? emulatorGamesCount : 0)
        }
        onClose={onCloseRemoveEmulator}
        buttonsIsDisabled={busy}
      >
        {emulatorGamesCount > 0 && (
          <CheckboxField
            label={t("remove_emulator_games", {
              count: emulatorGamesCount,
              name: emulatorName,
            })}
            checked={removeGames}
            disabled={busy}
            onChange={() => setRemoveGames((current) => !current)}
          />
        )}
      </ConfirmationModal>
    </>
  );
}
