import type { DiskUsage } from "@types";
import { MAX_DOWNLOAD_DIRECTORIES, MAX_OPTIONAL_DOWNLOAD_DIRECTORIES, addOptionalDownloadDirectory, getDownloadDirectoryTitle, removeDownloadDirectory, resolveDownloadDirectories, setDefaultDownloadDirectory } from "@shared";
import { DotsThreeVerticalIcon, PlusCircleIcon, TrashIcon } from "@phosphor-icons/react";
import { type MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ContextMenu, DropdownSelect, type DropdownSelectOption, FileExplorerModal, GridFocusGroup, HorizontalFocusGroup, UserDiskItem, VerticalFocusGroup, type ContextMenuItem } from "../../../components";
import { getItemFocusTarget } from "../../../helpers";
import { useUserPreferences } from "../../../hooks";
import type { FocusOverrides } from "../../../services";
import { SettingsSection } from "../settings-section";
import { SETTINGS_HEADER_RETURN_TARGET, DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID } from "../settings-navigation";
import "../download-directories-section.scss";
import { getDirectoryCardFocusId, getDirectoryCardNavigationOverrides, DOWNLOAD_DIRECTORIES_CONTROLS_REGION_ID, DOWNLOAD_DIRECTORIES_REGION_ID, DOWNLOAD_DIRECTORIES_ADD_BUTTON_ID, DOWNLOAD_DIRECTORIES_DISKS_REGION_ID } from "./download-directories-section-part-1";
import { persistDownloadDirectoryPreferences, openDirectoryMenuFromElement } from "./download-directories-section-part-2";
import type { DownloadDirectoriesSectionProps, DirectoryMenuState, DownloadDirectory } from "./download-directories-section-part-1";

export function DownloadDirectoriesSection({
  className,
}: Readonly<DownloadDirectoriesSectionProps>) {
  const { t } = useTranslation("big_picture");
  const userPreferences = useUserPreferences();
  const [defaultDownloadsPath, setDefaultDownloadsPath] = useState("");
  const [diskUsageByPath, setDiskUsageByPath] = useState<
    Record<string, DiskUsage | null>
  >({});
  const [directoryMenu, setDirectoryMenu] = useState<DirectoryMenuState | null>(
    null
  );
  const [filePickerOpen, setFilePickerOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;

    globalThis.window.electron.getDefaultDownloadsPath().then((path) => {
      if (!isMounted) return;

      setDefaultDownloadsPath(path);
    });

    return () => {
      isMounted = false;
    };
  }, []);

  const resolvedDirectories = useMemo(() => {
    if (!defaultDownloadsPath) {
      return null;
    }

    return resolveDownloadDirectories(userPreferences, defaultDownloadsPath);
  }, [defaultDownloadsPath, userPreferences]);

  useEffect(() => {
    if (!resolvedDirectories) {
      setDiskUsageByPath({});
      return;
    }

    let cancelled = false;

    const loadDiskUsage = async () => {
      const entries = await Promise.all(
        resolvedDirectories.allPaths.map(async (path) => {
          try {
            const usage =
              await globalThis.window.electron.getDiskFreeSpace(path);
            return [path, usage] as const;
          } catch {
            return [path, null] as const;
          }
        })
      );

      if (cancelled) return;

      setDiskUsageByPath(Object.fromEntries(entries));
    };

    void loadDiskUsage();

    return () => {
      cancelled = true;
    };
  }, [resolvedDirectories]);

  const directories = useMemo<Array<DownloadDirectory>>(() => {
    if (!resolvedDirectories) {
      return [];
    }

    return resolvedDirectories.allPaths.map((path) => {
      const diskUsage = diskUsageByPath[path] ?? null;
      const isSelected = path === resolvedDirectories.defaultPath;
      const canRemove = resolvedDirectories.optionalPaths.includes(path);

      return {
        title: getDownloadDirectoryTitle(path),
        path,
        freeBytes: diskUsage?.free ?? null,
        totalBytes: diskUsage?.total ?? null,
        isSelected,
        canRemove,
      };
    });
  }, [diskUsageByPath, resolvedDirectories]);

  const directoryOptions = useMemo<Array<DropdownSelectOption<string>>>(() => {
    return directories.map((directory) => ({
      value: directory.path,
      label: directory.title,
    }));
  }, [directories]);

  const selectedDefaultPath = resolvedDirectories?.defaultPath ?? "";
  const canAddDirectory =
    resolvedDirectories != null &&
    resolvedDirectories.savedPaths.length < MAX_OPTIONAL_DOWNLOAD_DIRECTORIES;
  const firstDirectoryFocusId = directories[0]
    ? getDirectoryCardFocusId(directories[0].path)
    : null;
  const disksLayoutClassName = `download-directories-section__disks download-directories-section__disks--${Math.min(
    directories.length,
    MAX_DOWNLOAD_DIRECTORIES
  )}`;
  const directoryFocusIds = useMemo(
    () =>
      directories.map((directory) => getDirectoryCardFocusId(directory.path)),
    [directories]
  );
  const directoryNavigationOverridesByFocusId = useMemo(
    () =>
      Object.fromEntries(
        directoryFocusIds.map((focusId, index) => [
          focusId,
          getDirectoryCardNavigationOverrides(
            directories.length,
            index,
            directoryFocusIds
          ),
        ])
      ),
    [directories.length, directoryFocusIds]
  );

  const controlsNavigationOverrides: FocusOverrides = useMemo(
    () => ({
      up: SETTINGS_HEADER_RETURN_TARGET,
      down: firstDirectoryFocusId
        ? getItemFocusTarget(firstDirectoryFocusId)
        : undefined,
    }),
    [firstDirectoryFocusId]
  );
  const disksNavigationOverrides: FocusOverrides = useMemo(
    () => ({
      up: {
        type: "region",
        regionId: DOWNLOAD_DIRECTORIES_CONTROLS_REGION_ID,
        entryDirection: "up",
        preferRememberedFocus: true,
      },
    }),
    []
  );

  const handleDefaultDirectoryChange = useCallback(
    async (nextDefaultPath: string) => {
      if (!defaultDownloadsPath) return;

      const nextPreferences = setDefaultDownloadDirectory(
        userPreferences,
        nextDefaultPath,
        defaultDownloadsPath
      );

      await persistDownloadDirectoryPreferences(nextPreferences);
    },
    [defaultDownloadsPath, userPreferences]
  );

  const handleAddDirectory = useCallback(async () => {
    if (!resolvedDirectories || !defaultDownloadsPath || !canAddDirectory) {
      return;
    }

    setFilePickerOpen(true);
  }, [canAddDirectory, defaultDownloadsPath, resolvedDirectories]);

  const handleFilePickerSelect = useCallback(
    async (nextPath: string) => {
      setFilePickerOpen(false);

      if (!nextPath || !defaultDownloadsPath) return;

      const nextPreferences = addOptionalDownloadDirectory(
        userPreferences,
        nextPath,
        defaultDownloadsPath
      );

      await persistDownloadDirectoryPreferences(nextPreferences);
    },
    [defaultDownloadsPath, userPreferences]
  );

  const handleFilePickerClose = useCallback(() => {
    setFilePickerOpen(false);
  }, []);

  const handleRemoveDirectory = useCallback(
    async (pathToRemove: string) => {
      if (!defaultDownloadsPath) return;

      const nextPreferences = removeDownloadDirectory(
        userPreferences,
        pathToRemove,
        defaultDownloadsPath
      );

      setDirectoryMenu(null);
      await persistDownloadDirectoryPreferences(nextPreferences);
    },
    [defaultDownloadsPath, userPreferences]
  );

  const menuItems = useMemo<Array<ContextMenuItem>>(() => {
    if (!directoryMenu) return [];

    return [
      {
        id: `remove-${directoryMenu.path}`,
        label: "Remove",
        icon: <TrashIcon size={18} />,
        danger: true,
        onSelect: async () => {
          await handleRemoveDirectory(directoryMenu.path);
        },
      },
    ];
  }, [directoryMenu, handleRemoveDirectory]);

  return (
    <SettingsSection
      title="Downloads Directories"
      description="Choose the default download location and add new directories for future game downloads."
      className={className}
    >
      <VerticalFocusGroup regionId={DOWNLOAD_DIRECTORIES_REGION_ID}>
        <HorizontalFocusGroup
          className="download-directories-section__controls"
          regionId={DOWNLOAD_DIRECTORIES_CONTROLS_REGION_ID}
          navigationOverrides={controlsNavigationOverrides}
        >
          <DropdownSelect
            className="download-directories-section__select"
            hideLabel
            value={selectedDefaultPath}
            options={directoryOptions}
            onValueChange={handleDefaultDirectoryChange}
            ariaLabel="Default download directory"
            focusId={DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID}
            focusNavigationOverrides={{
              up: SETTINGS_HEADER_RETURN_TARGET,
              right: getItemFocusTarget(DOWNLOAD_DIRECTORIES_ADD_BUTTON_ID),
              down: firstDirectoryFocusId
                ? getItemFocusTarget(firstDirectoryFocusId)
                : undefined,
            }}
          />

          <Button
            variant="secondary"
            size="small"
            icon={<PlusCircleIcon size={20} />}
            className="download-directories-section__add-button"
            disabled={!canAddDirectory}
            focusId={DOWNLOAD_DIRECTORIES_ADD_BUTTON_ID}
            focusNavigationOverrides={{
              up: SETTINGS_HEADER_RETURN_TARGET,
              left: getItemFocusTarget(DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID),
              down: firstDirectoryFocusId
                ? getItemFocusTarget(firstDirectoryFocusId)
                : undefined,
            }}
            onClick={() => {
              void handleAddDirectory();
            }}
          >
            Add Directory
          </Button>
        </HorizontalFocusGroup>

        <GridFocusGroup
          className={disksLayoutClassName}
          regionId={DOWNLOAD_DIRECTORIES_DISKS_REGION_ID}
          navigationOverrides={disksNavigationOverrides}
        >
          {directories.map((directory) => {
            const cardFocusId = getDirectoryCardFocusId(directory.path);

            return (
              <UserDiskItem
                key={directory.path}
                title={directory.title}
                path={directory.path}
                freeBytes={directory.freeBytes}
                totalBytes={directory.totalBytes}
                isSelected={directory.isSelected}
                className="download-directories-section__disk"
                focusId={cardFocusId}
                focusNavigationOverrides={
                  directoryNavigationOverridesByFocusId[cardFocusId]
                }
                focusActions={{
                  primary: "off",
                  press: directory.canRemove
                    ? {
                        y: () => {
                          const element =
                            globalThis.document.getElementById(cardFocusId);

                          if (!(element instanceof HTMLElement)) return;

                          openDirectoryMenuFromElement(
                            element,
                            directory,
                            cardFocusId,
                            setDirectoryMenu
                          );
                        },
                      }
                    : undefined,
                }}
                topRightContent={
                  directory.canRemove ? (
                    <Button
                      variant="secondary"
                      size="icon"
                      className="download-directories-section__disk-action"
                      icon={<DotsThreeVerticalIcon size={18} weight="bold" />}
                      aria-label={`Open actions for ${directory.title}`}
                      focusable={false}
                      onClick={(
                        event: ReactMouseEvent<HTMLButtonElement, MouseEvent>
                      ) => {
                        openDirectoryMenuFromElement(
                          event.currentTarget,
                          directory,
                          cardFocusId,
                          setDirectoryMenu
                        );
                      }}
                    >
                      {null}
                    </Button>
                  ) : null
                }
              />
            );
          })}
        </GridFocusGroup>
      </VerticalFocusGroup>

      <ContextMenu
        ariaLabel={
          directoryMenu
            ? `Directory actions for ${directoryMenu.title}`
            : "Directory actions"
        }
        items={menuItems}
        visible={directoryMenu?.visible ?? false}
        position={directoryMenu?.position ?? { x: 0, y: 0 }}
        restoreFocusId={directoryMenu?.restoreFocusId ?? null}
        onClose={() => setDirectoryMenu(null)}
      />

      <FileExplorerModal
        visible={filePickerOpen}
        onClose={handleFilePickerClose}
        onSelect={handleFilePickerSelect}
        title={t("file_explorer_select_download_directory")}
        initialPath={resolvedDirectories?.defaultPath}
        selectDirectory
      />
    </SettingsSection>
  );
}
