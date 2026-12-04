import { FileDirectoryIcon, PlusIcon, XIcon } from "@primer/octicons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RomFolderInfo } from "@renderer/pages/settings/emulation/emulation-detail-sections";
import { Button, FocusItem, VerticalFocusGroup } from "../../../../components";
import { EMULATION_DETAIL_ADD_FOLDER_BUTTON_ID, EMULATION_DETAIL_ROM_FOLDERS_REGION_ID, getEmulationRomFolderRemoveFocusId, getEmulationRomFolderToggleFocusId } from "../../settings-navigation";
import { formatRelative } from "../shared";
import type { RomFoldersSectionBPProps } from "./detail-sections-part-2";

export function RomFoldersSectionBP({
  folders,
  isBusy,
  addUpTargetId,
  rowsDownTargetId,
  onAddFolder,
  onToggleSubfolders,
  onRemoveRequest,
}: Readonly<RomFoldersSectionBPProps>) {
  const { t } = useTranslation("settings");

  const firstRomFolderFocusId = folders[0]
    ? getEmulationRomFolderToggleFocusId(folders[0].id)
    : null;

  return (
    <VerticalFocusGroup
      regionId={EMULATION_DETAIL_ROM_FOLDERS_REGION_ID}
      className="emulator-detail__section"
      asChild
    >
      <section>
        <header className="emulator-detail__section-header">
          <div className="emulator-detail__section-text">
            <h3>{t("rom_folders_section_title")}</h3>
            <p>{t("rom_folders_section_description")}</p>
          </div>
          <div className="emulator-detail__section-actions">
            <Button
              focusId={EMULATION_DETAIL_ADD_FOLDER_BUTTON_ID}
              focusNavigationOverrides={{
                left: { type: "block" },
                right: { type: "block" },
                up: {
                  type: "item",
                  itemId: addUpTargetId,
                },
                down: firstRomFolderFocusId
                  ? {
                      type: "item",
                      itemId: firstRomFolderFocusId,
                    }
                  : {
                      type: "item",
                      itemId: rowsDownTargetId,
                    },
              }}
              variant="secondary"
              disabled={isBusy}
              icon={<PlusIcon size={14} />}
              onClick={onAddFolder}
            >
              {t("add_folder")}
            </Button>
          </div>
        </header>

        <div className="emulator-detail__folders">
          {folders.length === 0 ? (
            <p className="emulator-detail__empty">{t("no_rom_folder")}</p>
          ) : null}

          {folders.map((folder, index) => (
            <div className="emulator-detail__row" key={folder.id}>
              <FileDirectoryIcon size={24} />

              <RomFolderInfo folder={folder} formatLastScan={formatRelative} />

              <FocusItem
                id={getEmulationRomFolderToggleFocusId(folder.id)}
                navigationOverrides={{
                  left: { type: "block" },
                  right: {
                    type: "item",
                    itemId: getEmulationRomFolderRemoveFocusId(folder.id),
                  },
                  up:
                    index === 0
                      ? {
                          type: "item",
                          itemId: EMULATION_DETAIL_ADD_FOLDER_BUTTON_ID,
                        }
                      : {
                          type: "item",
                          itemId: getEmulationRomFolderToggleFocusId(
                            folders[index - 1]!.id
                          ),
                        },
                  down:
                    index < folders.length - 1
                      ? {
                          type: "item",
                          itemId: getEmulationRomFolderToggleFocusId(
                            folders[index + 1]!.id
                          ),
                        }
                      : {
                          type: "item",
                          itemId: rowsDownTargetId,
                        },
                }}
                asChild
              >
                <label className="emulator-detail__subfolders-toggle">
                  <input
                    type="checkbox"
                    checked={folder.scanSubfolders}
                    disabled={isBusy}
                    onChange={() => onToggleSubfolders(folder)}
                  />
                  <span>{t("scan_subfolders")}</span>
                </label>
              </FocusItem>

              <FocusItem
                id={getEmulationRomFolderRemoveFocusId(folder.id)}
                navigationOverrides={{
                  left: {
                    type: "item",
                    itemId: getEmulationRomFolderToggleFocusId(folder.id),
                  },
                  right: { type: "block" },
                  up:
                    index === 0
                      ? {
                          type: "item",
                          itemId: EMULATION_DETAIL_ADD_FOLDER_BUTTON_ID,
                        }
                      : {
                          type: "item",
                          itemId: getEmulationRomFolderRemoveFocusId(
                            folders[index - 1]!.id
                          ),
                        },
                  down:
                    index < folders.length - 1
                      ? {
                          type: "item",
                          itemId: getEmulationRomFolderRemoveFocusId(
                            folders[index + 1]!.id
                          ),
                        }
                      : {
                          type: "item",
                          itemId: rowsDownTargetId,
                        },
                }}
                asChild
              >
                <button
                  type="button"
                  className="emulator-detail__remove"
                  onClick={() => onRemoveRequest(folder)}
                  aria-label={t("remove")}
                  disabled={isBusy}
                >
                  <XIcon size={16} />
                </button>
              </FocusItem>
            </div>
          ))}
        </div>
      </section>
    </VerticalFocusGroup>
  );
}

export interface LibraryStatsSectionBPProps {
  systemLabel: string;
  totalFiles: number;
  storageLabel: string;
  lastScanLabel: string;
  romFoldersCount: number;
  rescanUpTargetId: string;
  isBusy: boolean;
  onRescan: () => void;
  children?: ReactNode;
}
