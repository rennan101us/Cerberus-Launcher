import { ClockIcon, CpuIcon, DeviceDesktopIcon, HistoryIcon, KebabHorizontalIcon, PencilIcon, SyncIcon, TrashIcon } from "@primer/octicons-react";
import type { EmulationCloudSave, EmulationSavePlatform } from "@types";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ContextMenu, FocusItem, HorizontalFocusGroup, VerticalFocusGroup } from "../../../../components";
import { ConfirmationModal } from "../../../../components/modals";
import { useBigPictureToast, useUserDetails } from "../../../../hooks";
import { EMULATION_DETAIL_CLOUD_REFRESH_BUTTON_ID, EMULATION_DETAIL_CLOUD_SAVES_REGION_ID, getEmulationCloudMenuFocusId } from "../../settings-navigation";
import { SETTINGS_TOAST_OPTIONS } from "../shared";
import { useCloudConnector } from "@renderer/hooks/use-cloud-connector";
import ConsoleBackside from "@renderer/assets/emulation/console-backside.svg?react";
import cerberusSaveCard from "@renderer/assets/emulation/icons/cerberus-save-card.png";
import { getDolphinSavePlatformLabel, formatDate, RestoreModal, RenameModal } from "./cloud-saves-section-part-1";
import type { CloudSavesSectionProps } from "./cloud-saves-section-part-1";

export function CloudSavesSection({
  config,
  refreshKey,
  upTargetId,
}: Readonly<CloudSavesSectionProps>) {
  const { t } = useTranslation("settings");
  const { hasActiveSubscription } = useUserDetails();
  const { showSuccessToast } = useBigPictureToast();
  const platforms = useMemo<EmulationSavePlatform[]>(
    () =>
      config.system === "dolphin"
        ? ["gamecube", "wii"]
        : [config.system as EmulationSavePlatform],
    [config.system]
  );
  const [saves, setSaves] = useState<EmulationCloudSave[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<EmulationCloudSave | null>(
    null
  );
  const [renameTarget, setRenameTarget] = useState<EmulationCloudSave | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<EmulationCloudSave | null>(
    null
  );
  const [openMenu, setOpenMenu] = useState<{
    key: string;
    position: { x: number; y: number };
  } | null>(null);

  const { stageRef, consoleRef, gridRef, connector } = useCloudConnector(saves);

  const loadSaves = useCallback(async () => {
    if (!hasActiveSubscription) {
      setSaves([]);
      return;
    }

    setIsRefreshing(true);

    try {
      const groups = await Promise.all(
        platforms.map((platform) =>
          globalThis.window.electron.listEmulationSaves(platform)
        )
      );
      setSaves(groups.flat());
    } finally {
      setIsRefreshing(false);
    }
  }, [hasActiveSubscription, platforms]);

  useEffect(() => {
    void loadSaves();
  }, [loadSaves, refreshKey]);

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;

    await globalThis.window.electron.deleteEmulationSave(deleteTarget.id);
    setDeleteTarget(null);
    showSuccessToast("Cloud save removed", SETTINGS_TOAST_OPTIONS);
    await loadSaves();
  }, [deleteTarget, loadSaves, showSuccessToast]);

  if (!hasActiveSubscription || saves.length === 0) {
    return null;
  }

  const firstSaveMenuId = getEmulationCloudMenuFocusId(saves[0]!.id);

  return (
    <>
      <VerticalFocusGroup
        regionId={EMULATION_DETAIL_CLOUD_SAVES_REGION_ID}
        className="emulator-detail__section emulator-detail__cloud-section"
      >
        <header className="emulator-detail__section-header">
          <div className="emulator-detail__section-text">
            <h3>{t("cloud_saves_section_title")}</h3>
            <p>{t("cloud_saves_section_description")}</p>
          </div>
          <HorizontalFocusGroup className="emulator-detail__section-actions">
            <Button
              focusId={EMULATION_DETAIL_CLOUD_REFRESH_BUTTON_ID}
              focusNavigationOverrides={{
                left: { type: "block" },
                right: { type: "block" },
                up: { type: "item", itemId: upTargetId },
                down: { type: "item", itemId: firstSaveMenuId },
              }}
              variant="secondary"
              disabled={isRefreshing}
              icon={
                <SyncIcon
                  size={13}
                  className={
                    isRefreshing
                      ? "emulator-detail__redetect-icon--spinning"
                      : undefined
                  }
                />
              }
              onClick={() => {
                void loadSaves();
              }}
            >
              {t("cloud_refresh")}
            </Button>
          </HorizontalFocusGroup>
        </header>

        <div className="emulator-detail__cloud-stage" ref={stageRef}>
          <div className="emulator-detail__cloud-console" ref={consoleRef}>
            <ConsoleBackside />
          </div>

          <svg
            className="emulator-detail__cloud-connector"
            width={connector.width}
            height={connector.height}
            viewBox={`0 0 ${connector.width} ${connector.height}`}
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            {connector.path ? (
              <path
                d={connector.path}
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </svg>

          <div className="emulator-detail__cloud-grid" ref={gridRef}>
            {saves.map((save, index) => {
              const saveName = save.label ?? save.fileName;
              const platformLabel =
                config.system === "dolphin"
                  ? getDolphinSavePlatformLabel(save.platform)
                  : null;
              const menuId = getEmulationCloudMenuFocusId(save.id);
              const previousSave = saves[index - 1];
              const nextSave = saves[index + 1];

              return (
                <div
                  key={save.id}
                  className={`emulator-detail__cloud-card${
                    platformLabel
                      ? " emulator-detail__cloud-card--with-platform"
                      : ""
                  }`}
                >
                  <div className="emulator-detail__cloud-card-top">
                    <img
                      className="emulator-detail__cloud-card-art"
                      src={cerberusSaveCard}
                      alt=""
                    />

                    <FocusItem
                      id={menuId}
                      navigationOverrides={{
                        left: previousSave
                          ? {
                              type: "item",
                              itemId: getEmulationCloudMenuFocusId(
                                previousSave.id
                              ),
                            }
                          : {
                              type: "block",
                            },
                        right: nextSave
                          ? {
                              type: "item",
                              itemId: getEmulationCloudMenuFocusId(nextSave.id),
                            }
                          : {
                              type: "block",
                            },
                        up: {
                          type: "item",
                          itemId: EMULATION_DETAIL_CLOUD_REFRESH_BUTTON_ID,
                        },
                      }}
                      asChild
                    >
                      <button
                        type="button"
                        className="emulator-detail__cloud-menu"
                        aria-label={saveName}
                        onClick={(event) => {
                          const rect =
                            event.currentTarget.getBoundingClientRect();
                          setOpenMenu({
                            key: save.id,
                            position: {
                              x: rect.right - 8,
                              y: rect.bottom + 8,
                            },
                          });
                        }}
                      >
                        <KebabHorizontalIcon
                          size={16}
                          className="emulator-detail__cloud-menu-icon"
                        />
                      </button>
                    </FocusItem>

                    <ContextMenu
                      visible={openMenu?.key === save.id}
                      position={openMenu?.position ?? { x: 0, y: 0 }}
                      restoreFocusId={menuId}
                      onClose={() => setOpenMenu(null)}
                      ariaLabel={saveName}
                      items={[
                        {
                          id: "restore",
                          icon: <HistoryIcon size={16} />,
                          label: t("cloud_restore"),
                          onSelect: () => setRestoreTarget(save),
                        },
                        {
                          id: "rename",
                          icon: <PencilIcon size={16} />,
                          label: t("cloud_rename_title"),
                          onSelect: () => setRenameTarget(save),
                        },
                        {
                          id: "delete",
                          icon: <TrashIcon size={16} />,
                          label: t("cloud_delete"),
                          danger: true,
                          onSelect: () => setDeleteTarget(save),
                        },
                      ]}
                    />
                  </div>

                  <div className="emulator-detail__cloud-card-title-row">
                    <span
                      className="emulator-detail__cloud-card-title"
                      title={saveName}
                    >
                      {saveName}
                    </span>
                  </div>

                  <div className="emulator-detail__cloud-card-info">
                    <span title={save.hostname ?? undefined}>
                      <DeviceDesktopIcon size={16} />
                      {save.hostname ?? "—"}
                    </span>
                    {platformLabel && (
                      <span>
                        <CpuIcon size={16} />
                        {platformLabel}
                      </span>
                    )}
                    <span>
                      <ClockIcon size={16} />
                      {formatDate(save.localLastModifiedAt)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </VerticalFocusGroup>

      <RestoreModal
        save={restoreTarget}
        platform={restoreTarget?.platform ?? platforms[0]}
        onClose={() => setRestoreTarget(null)}
        onRestored={() => {
          void loadSaves();
        }}
      />

      <RenameModal
        save={renameTarget}
        onClose={() => setRenameTarget(null)}
        onRenamed={() => {
          void loadSaves();
        }}
      />

      <ConfirmationModal
        visible={deleteTarget !== null}
        title={t("cloud_delete_title")}
        description={t("cloud_delete_description", {
          name: deleteTarget?.label ?? deleteTarget?.fileName ?? "",
        })}
        confirmLabel={t("cloud_delete")}
        danger
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </>
  );
}
