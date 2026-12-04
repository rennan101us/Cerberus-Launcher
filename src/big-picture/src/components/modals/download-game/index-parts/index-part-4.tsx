import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Downloader, getRepackUriParts } from "@shared";
import { DOWNLOADER_NAME, IS_DESKTOP } from "../../../../constants";
import { getDownloaderAvailabilityOptions } from "../../../../helpers";
import { FileExplorerModal } from "../../../common/file-explorer-modal";
import { useFeature, useBigPictureToast, useUserPreferences, useUserDetails } from "../../../../hooks";
import { Button, Checkbox, GridFocusGroup, Tabs, type TabsItem, UserDiskItem, VerticalFocusGroup } from "../../../common";
import { CheckCircle, DownloadSimpleIcon, StarIcon } from "@phosphor-icons/react";
import { readActiveLibraryDownload } from "../download-queue";
import { SelectiveFilesPickerModal } from "../selective-files-picker";
import { DOWNLOAD_GAME_AUTOMATIC_EXTRACT_CHECKBOX_ID, DOWNLOAD_GAME_DELETE_ARCHIVE_CHECKBOX_ID, type DownloadGameOptionsProps } from "../download-game-types";
import "../styles.scss";

export function DownloadGameOptions({
  game,
  option,
  visible,
  onClose,
  downloadDirectorySuggestions,
  selectedDownloadPath,
  automaticExtractionEnabled,
  deleteArchiveFilesAfterExtraction,
  onSelectDownloadPath,
  onAutomaticExtractionChange,
  onDeleteArchiveFilesAfterExtractionChange,
}: Readonly<DownloadGameOptionsProps>) {
  const { t } = useTranslation("game_details");
  const { showErrorToast } = useBigPictureToast();
  const [selectedDownloader, setSelectedDownloader] = useState<string>();
  const [hasDownloaderTabsInteracted, setHasDownloaderTabsInteracted] =
    useState(false);
  const [hasActiveDownload, setHasActiveDownload] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { features } = useFeature();
  const userPreferences = useUserPreferences();
  const { hasActiveSubscription } = useUserDetails();
  const isOptionsInteractionLocked = isSubmitting;

  const availableDownloaderOptions = useMemo(() => {
    return getDownloaderAvailabilityOptions(
      option,
      userPreferences,
      features,
      hasActiveSubscription
    ).filter((downloaderOption) => downloaderOption.isAvailable);
  }, [features, option, userPreferences, hasActiveSubscription]);

  const downloaderItems = useMemo(() => {
    return availableDownloaderOptions.map((downloaderOption) => ({
      value: String(downloaderOption.downloader),
      disabled: isOptionsInteractionLocked,
      label: (
        <span className="download-game-modal__downloader-option-label">
          <span className="download-game-modal__downloader-option-slot download-game-modal__downloader-option-slot--left">
            {downloaderOption.downloader === Downloader.Hydra && (
              <StarIcon
                size={14}
                weight="fill"
                aria-hidden="true"
                className="download-game-modal__downloader-option-icon"
              />
            )}
          </span>
          <span className="download-game-modal__downloader-option-name">
            {DOWNLOADER_NAME[downloaderOption.downloader]}
          </span>
          <span className="download-game-modal__downloader-option-slot download-game-modal__downloader-option-slot--right">
            <span className="download-game-modal__downloader-option-checkmark-wrap">
              <AnimatePresence initial={false}>
                {selectedDownloader === String(downloaderOption.downloader) && (
                  <motion.span
                    key="selected-checkmark"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 34,
                      mass: 0.8,
                    }}
                    className="download-game-modal__downloader-option-checkmark-wrap"
                  >
                    <CheckCircle
                      size={16}
                      weight="fill"
                      aria-hidden="true"
                      className="download-game-modal__downloader-option-checkmark"
                    />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          </span>
        </span>
      ),
    })) satisfies Array<TabsItem<string>>;
  }, [
    availableDownloaderOptions,
    isOptionsInteractionLocked,
    selectedDownloader,
  ]);

  const getDefaultDownloader = useCallback(
    (availableDownloaders: Downloader[]) => {
      if (availableDownloaders.length === 0) return null;

      if (availableDownloaders.includes(Downloader.RealDebrid)) {
        return Downloader.RealDebrid;
      }

      if (availableDownloaders.includes(Downloader.Premiumize)) {
        return Downloader.Premiumize;
      }

      if (availableDownloaders.includes(Downloader.AllDebrid)) {
        return Downloader.AllDebrid;
      }

      if (availableDownloaders.includes(Downloader.TorBox)) {
        return Downloader.TorBox;
      }

      return availableDownloaders[0];
    },
    []
  );

  useEffect(() => {
    const availableDownloaders = availableDownloaderOptions.map(
      (downloaderOption) => downloaderOption.downloader
    );
    const defaultDownloader = getDefaultDownloader(availableDownloaders);
    const availableDownloaderValues = new Set(
      availableDownloaders.map((downloader) => String(downloader))
    );

    setSelectedDownloader((currentSelectedDownloader) => {
      if (
        currentSelectedDownloader &&
        availableDownloaderValues.has(currentSelectedDownloader)
      ) {
        return currentSelectedDownloader;
      }

      return defaultDownloader != null ? String(defaultDownloader) : undefined;
    });
  }, [availableDownloaderOptions, getDefaultDownloader]);

  useEffect(() => {
    if (!visible || !IS_DESKTOP) {
      setHasActiveDownload(false);
      return;
    }

    let cancelled = false;

    const refreshActiveDownloadState = async () => {
      const activeDownload = await readActiveLibraryDownload(
        globalThis.window.electron.getLibrary
      );

      if (cancelled) return;

      setHasActiveDownload(activeDownload);
    };

    void refreshActiveDownloadState();

    const unsubscribe = globalThis.window.electron.onDownloadsUpdated(() => {
      void refreshActiveDownloadState();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !IS_DESKTOP) {
      setSelectedDownloader(undefined);
      setHasDownloaderTabsInteracted(false);
      setIsSubmitting(false);
    }
  }, [visible]);

  const resolvedDownloader = useMemo(() => {
    if (!selectedDownloader) return null;

    return Number(selectedDownloader) as Downloader;
  }, [selectedDownloader]);
  const selectedDownloaderOption = useMemo(() => {
    if (resolvedDownloader == null) return null;

    return (
      availableDownloaderOptions.find(
        (downloaderOption) => downloaderOption.downloader === resolvedDownloader
      ) ?? null
    );
  }, [availableDownloaderOptions, resolvedDownloader]);

  const selectedUri = selectedDownloaderOption?.availableUri ?? null;
  const hasAvailableDownloader = availableDownloaderOptions.length > 0;

  const handleDownloaderTabsValueChange = useCallback(
    (nextValue: string) => {
      if (isOptionsInteractionLocked) return;

      setHasDownloaderTabsInteracted(true);
      setSelectedDownloader(nextValue);
    },
    [isOptionsInteractionLocked]
  );

  const [isDirectoryPickerOpen, setIsDirectoryPickerOpen] = useState(false);
  const [isFilesPickerOpen, setIsFilesPickerOpen] = useState(false);
  const [selectedFileIndices, setSelectedFileIndices] = useState<
    number[] | null
  >(null);

  const canSelectIndividualFiles = Boolean(
    selectedUri &&
      (selectedUri.startsWith("magnet:") ||
        resolvedDownloader === Downloader.Torrent ||
        resolvedDownloader === Downloader.RealDebrid ||
        resolvedDownloader === Downloader.TorBox ||
        resolvedDownloader === Downloader.Premiumize ||
        resolvedDownloader === Downloader.AllDebrid)
  );

  useEffect(() => {
    setSelectedFileIndices(null);
  }, [selectedUri, resolvedDownloader]);

  const isSubmitDisabled =
    isSubmitting ||
    !selectedDownloadPath ||
    resolvedDownloader == null ||
    !selectedUri;

  const handleStartDownload = async () => {
    if (
      !IS_DESKTOP ||
      !selectedDownloadPath ||
      resolvedDownloader == null ||
      !selectedUri
    ) {
      return;
    }

    const payload = {
      objectId: game.objectId,
      title: game.title,
      shop: game.shop,
      uri: selectedUri,
      parts: getRepackUriParts(option, selectedUri),
      downloadPath: selectedDownloadPath,
      downloader: resolvedDownloader,
      automaticallyExtract: automaticExtractionEnabled,
      automaticallyDeleteArchiveFiles: deleteArchiveFilesAfterExtraction,
      fileSize: option.fileSize,
      ...(selectedFileIndices && selectedFileIndices.length > 0
        ? { fileIndices: selectedFileIndices }
        : {}),
    } as const;

    setIsSubmitting(true);
    let shouldQueue = hasActiveDownload;

    try {
      shouldQueue = await readActiveLibraryDownload(
        globalThis.window.electron.getLibrary
      );

      const response = shouldQueue
        ? await globalThis.window.electron.addGameToQueue(payload)
        : await globalThis.window.electron.startGameDownload(payload);

      if (response.ok) {
        onClose();
        return;
      }

      showErrorToast("Download failed", {
        fallbackVisual: "downloads",
        color: "var(--error)",
        message: response.error?.startsWith("download_error_")
          ? t(response.error)
          : (response.error ??
            "Cerberus couldn't start this download. Try again in a moment."),
      });

      console.error("download-game-modal failed to submit download", {
        action: shouldQueue ? "queue" : "start",
        error: response.error,
        game,
        option,
        downloader: resolvedDownloader,
        downloadPath: selectedDownloadPath,
        uri: selectedUri,
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Cerberus couldn't start this download. Try again in a moment.";
      showErrorToast("Download failed", {
        fallbackVisual: "downloads",
        color: "var(--error)",
        message,
      });

      console.error("download-game-modal failed to submit download", {
        action: hasActiveDownload ? "queue" : "start",
        error,
        game,
        option,
        downloader: resolvedDownloader,
        downloadPath: selectedDownloadPath,
        uri: selectedUri,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="download-game-modal__options">
      <VerticalFocusGroup className="download-game-modal__options-stack">
        <div className="download-game-modal__chosen-repack">
          <p className="download-game-modal__chosen-repack-label">
            Chosen Option
          </p>
          <p className="download-game-modal__chosen-repack-title">
            {option.title}
          </p>
        </div>

        <div className="download-game-modal__downloader">
          <div className="download-game-modal__downloader-copy">
            <p className="download-game-modal__downloader-label">Downloader</p>
            <p className="download-game-modal__downloader-description">
              Choose a download method
            </p>
          </div>

          {hasAvailableDownloader ? (
            <Tabs
              items={downloaderItems}
              value={selectedDownloader}
              defaultValue={downloaderItems[0]?.value}
              onValueChange={handleDownloaderTabsValueChange}
              itemsFocusable={false}
              animateSegmentedIndicator={hasDownloaderTabsInteracted}
              variant="segmented"
              ariaLabel="Download methods"
              className="download-game-modal__downloader-tabs"
            />
          ) : (
            <p className="download-game-modal__downloader-empty">
              No download methods are available for your current setup.
            </p>
          )}
        </div>

        <div className="download-game-modal__directory">
          <div className="download-game-modal__directory-copy">
            <p className="download-game-modal__directory-label">
              Download directory
            </p>
            <p className="download-game-modal__directory-description">
              To create or change the default download folders, go to{" "}
              <span>Settings</span>
            </p>
          </div>

          <GridFocusGroup
            className="download-game-modal__directory-disks"
            style={{
              display: "grid",
              width: "100%",
              alignItems: "stretch",
              gap: "calc(var(--spacing-unit) * 2)",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            }}
          >
            {downloadDirectorySuggestions.map((directory, index) => {
              const shouldSpanFullWidth =
                downloadDirectorySuggestions.length % 2 === 1 &&
                index === downloadDirectorySuggestions.length - 1;

              return (
                <UserDiskItem
                  key={directory.path}
                  title={directory.title}
                  path={directory.path}
                  freeBytes={directory.freeBytes}
                  totalBytes={directory.totalBytes}
                  isSelected={selectedDownloadPath === directory.path}
                  showSelectedIndicator
                  stealFocusOnAppear={index === 0}
                  onClick={
                    isOptionsInteractionLocked
                      ? undefined
                      : () => onSelectDownloadPath(directory.path)
                  }
                  focusNavigationState={
                    isOptionsInteractionLocked ? "disabled" : undefined
                  }
                  className={
                    shouldSpanFullWidth
                      ? "download-game-modal__directory-disk download-game-modal__directory-disk--full-width"
                      : "download-game-modal__directory-disk"
                  }
                />
              );
            })}
          </GridFocusGroup>

          <div style={{ marginTop: "8px" }}>
            <Button
              focusId="download-game-modal-browse-dir"
              variant="secondary"
              size="small"
              onClick={() => setIsDirectoryPickerOpen(true)}
            >
              Escolher outra pasta (Finder)
            </Button>
          </div>

          <FileExplorerModal
            visible={isDirectoryPickerOpen}
            title="Selecionar pasta de download"
            selectDirectory
            initialPath={selectedDownloadPath || undefined}
            onClose={() => setIsDirectoryPickerOpen(false)}
            onSelect={(pickedPath) => {
              onSelectDownloadPath(pickedPath);
              setIsDirectoryPickerOpen(false);
            }}
          />
        </div>

        <div className="download-game-modal__download-options">
          <Checkbox
            block
            focusId={DOWNLOAD_GAME_AUTOMATIC_EXTRACT_CHECKBOX_ID}
            label="Automatically extract downloaded files"
            checked={automaticExtractionEnabled}
            disabled={isOptionsInteractionLocked}
            onChange={onAutomaticExtractionChange}
          />

          <Checkbox
            block
            focusId={DOWNLOAD_GAME_DELETE_ARCHIVE_CHECKBOX_ID}
            label="Always delete archive files after extraction"
            checked={deleteArchiveFilesAfterExtraction}
            disabled={isOptionsInteractionLocked}
            onChange={onDeleteArchiveFilesAfterExtractionChange}
          />
        </div>

        {canSelectIndividualFiles ? (
          <div style={{ marginTop: "6px" }}>
            <Button
              focusId="download-game-modal-select-files"
              variant="secondary"
              size="small"
              disabled={isOptionsInteractionLocked}
              onClick={() => setIsFilesPickerOpen(true)}
            >
              {selectedFileIndices && selectedFileIndices.length > 0
                ? `Arquivos selecionados (${selectedFileIndices.length})`
                : "Selecionar arquivos individuais"}
            </Button>
          </div>
        ) : null}

        <SelectiveFilesPickerModal
          visible={isFilesPickerOpen}
          uri={selectedUri}
          downloader={resolvedDownloader}
          selectedIndices={selectedFileIndices}
          onConfirm={setSelectedFileIndices}
          onClose={() => setIsFilesPickerOpen(false)}
        />

        <div className="download-game-modal__actions">
          <Button
            icon={<DownloadSimpleIcon size={20} />}
            loading={isSubmitting}
            disabled={isSubmitDisabled}
            onClick={handleStartDownload}
          >
            {hasActiveDownload ? "Add to Queue" : "Start Download"}
          </Button>
        </div>
      </VerticalFocusGroup>
    </div>
  );
}
