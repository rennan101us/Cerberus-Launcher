import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { IS_DESKTOP } from "../../../../constants";
import useEmblaCarousel from "embla-carousel-react";
import { sortDownloadOptions } from "../../../../helpers";
import { SourceAnchor } from "../../../common/source-anchor";
import { DownloadSourceOption } from "../../../common/download-source-option";
import { SteamDownloadOption } from "../../../common/download-source-option/steam-download-option";
import { DownloadSourceOptionSkeleton, SourceAnchorSkeleton } from "../../../skeletons";
import { useNavigationStore } from "../../../../stores";
import { Button, DropdownSelect, EmptyState, HorizontalFocusGroup, Input, VerticalFocusGroup } from "../../../common";
import { MagnifyingGlassIcon, SortAscendingIcon } from "@phosphor-icons/react";
import { EpicDownloadOption } from "../../../common/download-source-option/epic-download-option";
import { GogDownloadOption } from "../../../common/download-source-option/gog-download-option";
import { DOWNLOAD_GAME_EMPTY_STATE_SETTINGS_BUTTON_ID, DOWNLOAD_GAME_SOURCE_CAROUSEL_REGION_ID, DOWNLOAD_SORT_OPTIONS, SLIDE_MEASUREMENT_EPSILON_PX, getSearchQueryPreview, getSourceFocusId, type DownloadGameSourceListProps } from "../download-game-types";
import { getSourceTrackPadding, syncSourceThresholdFocusScroll } from "../source-carousel-helpers";

export function DownloadGameSourceList({
  onClose,
  steamOption,
  epicOption,
  gogOption,
  onSelectOption,
  downloadOptions,
  localDownloadSources,
  isCheckingSources,
  isLoading,
  emptyStateReason,
  searchTerm,
  onSearchTermChange,
  selectedSources,
  onToggleSource,
  selectedSortOption,
  onSelectedSortOptionChange,
}: Readonly<DownloadGameSourceListProps>) {
  const { t } = useTranslation("big_picture");
  const navigate = useNavigate();
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const [sourcesViewportRef, sourcesEmblaApi] = useEmblaCarousel({
    align: "start",
    containScroll: "trimSnaps",
    duration: 10,
  });
  const sourcesViewportElementRef = useRef<HTMLDivElement | null>(null);
  const lastAlignedFocusIdRef = useRef<string | null>(null);
  const previousFocusedSourceIndexRef = useRef<number | null>(null);
  const [sourceTrackPaddingEndPx, setSourceTrackPaddingEndPx] = useState(0);

  const localDownloadSourceNameById = useMemo(
    () =>
      new Map(
        localDownloadSources.map((downloadSource) => [
          downloadSource.id,
          downloadSource.name,
        ])
      ),
    [localDownloadSources]
  );
  const downloadSources = useMemo(() => {
    return localDownloadSources.map((downloadSource) => ({
      id: downloadSource.id,
      name: downloadSource.name,
    }));
  }, [localDownloadSources]);
  const sourceItems = useMemo(
    () =>
      downloadSources.map((source, index) => ({
        ...source,
        focusId: getSourceFocusId(source.id, source.name, index),
      })),
    [downloadSources]
  );
  const firstSourceFocusId = sourceItems[0]?.focusId;

  const filteredDownloadOptions = useMemo(() => {
    const term = searchTerm.toLowerCase();

    return downloadOptions
      .filter((option) => option.title.toLowerCase().includes(term))
      .filter((option) => {
        if (selectedSources.length === 0) return true;

        return selectedSources.includes(option.downloadSourceId);
      });
  }, [downloadOptions, searchTerm, selectedSources]);

  const sortedDownloadOptions = useMemo(
    () => sortDownloadOptions(filteredDownloadOptions, selectedSortOption),
    [filteredDownloadOptions, selectedSortOption]
  );
  const isSourceListLoading = isCheckingSources || isLoading;
  const hasStructuralEmptyState =
    !isSourceListLoading && emptyStateReason !== null;
  const trimmedSearchTerm = searchTerm.trim();
  const searchQueryPreview = getSearchQueryPreview(trimmedSearchTerm);
  const hasSearchEmptyState =
    !isSourceListLoading &&
    !hasStructuralEmptyState &&
    sortedDownloadOptions.length === 0 &&
    trimmedSearchTerm.length > 0;
  const steamOptionTerm = trimmedSearchTerm.toLowerCase();
  const showSteamOption =
    steamOption !== null &&
    !isSourceListLoading &&
    selectedSources.length === 0 &&
    (!steamOptionTerm ||
      "steam".includes(steamOptionTerm) ||
      steamOption.title.toLowerCase().includes(steamOptionTerm));
  const showEpicOption =
    epicOption !== null &&
    !isSourceListLoading &&
    selectedSources.length === 0 &&
    (!steamOptionTerm ||
      "epic games".includes(steamOptionTerm) ||
      epicOption.title.toLowerCase().includes(steamOptionTerm));
  const showGogOption =
    gogOption !== null &&
    !isSourceListLoading &&
    selectedSources.length === 0 &&
    (!steamOptionTerm ||
      "gog".includes(steamOptionTerm) ||
      gogOption.title.toLowerCase().includes(steamOptionTerm));
  const hasOfficialOption = showSteamOption || showEpicOption || showGogOption;
  const showStructuralEmptyState =
    hasStructuralEmptyState && !hasOfficialOption;
  const showSearchEmptyState = hasSearchEmptyState && !hasOfficialOption;
  const showDownloadOptions =
    !isSourceListLoading && !hasStructuralEmptyState && !hasSearchEmptyState;
  const sourceTrackStyle = useMemo(
    () =>
      ({
        "--download-game-modal-source-track-padding-end": `${sourceTrackPaddingEndPx}px`,
      }) as CSSProperties,
    [sourceTrackPaddingEndPx]
  );
  const setCombinedSourcesViewportRef = useCallback(
    (node: HTMLDivElement | null) => {
      sourcesViewportElementRef.current = node;
      sourcesViewportRef(node);
    },
    [sourcesViewportRef]
  );
  const measureSourceTrackPaddingEnd = useCallback(() => {
    if (
      !sourcesEmblaApi ||
      !sourcesViewportElementRef.current ||
      isSourceListLoading
    ) {
      setSourceTrackPaddingEndPx(0);
      return;
    }

    const slideNodes = sourcesEmblaApi.slideNodes();
    const lastSlideNode = slideNodes[slideNodes.length - 1];

    if (!lastSlideNode) {
      setSourceTrackPaddingEndPx(0);
      return;
    }

    const viewportWidth =
      sourcesViewportElementRef.current.getBoundingClientRect().width;
    const lastSlideWidth = lastSlideNode.getBoundingClientRect().width;
    const endPadding = getSourceTrackPadding(viewportWidth, lastSlideWidth);

    setSourceTrackPaddingEndPx((currentEnd) =>
      Math.abs(currentEnd - endPadding) <= SLIDE_MEASUREMENT_EPSILON_PX
        ? currentEnd
        : endPadding
    );
  }, [isSourceListLoading, sourcesEmblaApi]);
  const alignFocusedSource = useCallback(
    (focusedIndex: number, focusId: string, restoreFocus = false) => {
      if (
        !sourcesEmblaApi ||
        !sourcesViewportElementRef.current ||
        isSourceListLoading
      ) {
        return;
      }

      syncSourceThresholdFocusScroll(
        sourcesEmblaApi,
        sourcesViewportElementRef.current,
        restoreFocus ? null : previousFocusedSourceIndexRef.current,
        focusedIndex,
        restoreFocus
      );

      previousFocusedSourceIndexRef.current = focusedIndex;
      lastAlignedFocusIdRef.current = focusId;
    },
    [isSourceListLoading, sourcesEmblaApi]
  );
  const handleSourceFocused = useCallback(
    (focusedIndex: number) => {
      const focusedSource = sourceItems[focusedIndex];

      if (!focusedSource) return;

      alignFocusedSource(focusedIndex, focusedSource.focusId);
    },
    [alignFocusedSource, sourceItems]
  );

  useEffect(() => {
    const viewportElement = sourcesViewportElementRef.current;

    if (!viewportElement) return;

    const resizeObserver = new ResizeObserver(() => {
      measureSourceTrackPaddingEnd();
    });

    resizeObserver.observe(viewportElement);

    return () => {
      resizeObserver.disconnect();
    };
  }, [measureSourceTrackPaddingEnd]);

  useEffect(() => {
    const animationFrameId = globalThis.requestAnimationFrame(() => {
      measureSourceTrackPaddingEnd();
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
    };
  }, [measureSourceTrackPaddingEnd, sourceItems]);

  useEffect(() => {
    if (!sourcesEmblaApi || isSourceListLoading) return;

    const animationFrameId = globalThis.requestAnimationFrame(() => {
      sourcesEmblaApi.reInit();
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
    };
  }, [isSourceListLoading, sourceTrackPaddingEndPx, sourcesEmblaApi]);

  useEffect(() => {
    if (!currentFocusId || isSourceListLoading) return;

    const focusedIndex = sourceItems.findIndex(
      (sourceItem) => sourceItem.focusId === currentFocusId
    );

    if (focusedIndex === -1) return;
    if (lastAlignedFocusIdRef.current === currentFocusId) return;

    const animationFrameId = globalThis.requestAnimationFrame(() => {
      alignFocusedSource(focusedIndex, currentFocusId, true);
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
    };
  }, [
    alignFocusedSource,
    currentFocusId,
    isSourceListLoading,
    sourceItems,
    sourcesEmblaApi,
  ]);

  useEffect(() => {
    lastAlignedFocusIdRef.current = null;
    previousFocusedSourceIndexRef.current = null;
  }, [sourceItems]);

  let optionsTransitionKey: string;

  if (isSourceListLoading) {
    optionsTransitionKey = "loading";
  } else if (showStructuralEmptyState) {
    optionsTransitionKey = `empty-${emptyStateReason}`;
  } else if (showSearchEmptyState) {
    optionsTransitionKey = "search-empty";
  } else {
    optionsTransitionKey = `sorted-${selectedSortOption}-${selectedSources.toSorted((a, b) => a.localeCompare(b)).join("|") || "all"}`;
  }

  const handleOpenSettings = useCallback(() => {
    onClose();
    navigate(
      `${IS_DESKTOP ? "/big-picture" : ""}/settings?tab=downloads&section=sources`
    );
  }, [navigate, onClose]);

  const handleClearSearch = useCallback(() => {
    onSearchTermChange("");
  }, [onSearchTermChange]);

  return (
    <VerticalFocusGroup className="download-game-modal__source-list">
      {!hasStructuralEmptyState && (
        <>
          <Input
            focusId="download-game-modal-search-input"
            placeholder="Search options"
            value={searchTerm}
            onChange={(e) => onSearchTermChange(e.target.value)}
            iconLeft={<MagnifyingGlassIcon size={24} />}
          />

          <HorizontalFocusGroup
            className="download-game-modal__source-list__toolbar"
            navigationOrder={1}
          >
            <div className="download-game-modal__source-list__sources-carousel">
              <div
                className="download-game-modal__source-list__sources-viewport"
                ref={setCombinedSourcesViewportRef}
              >
                <HorizontalFocusGroup
                  className="download-game-modal__source-list__sources"
                  regionId={DOWNLOAD_GAME_SOURCE_CAROUSEL_REGION_ID}
                  style={sourceTrackStyle}
                >
                  {isSourceListLoading &&
                    Array.from({ length: 5 }, (_, index) => (
                      <div
                        key={`source-anchor-skeleton-${index}`}
                        className="download-game-modal__source-list__source-slide"
                      >
                        <SourceAnchorSkeleton size="large" />
                      </div>
                    ))}

                  {!isSourceListLoading &&
                    sourceItems.map(({ id, name, focusId }, index) => (
                      <div
                        key={focusId}
                        className="download-game-modal__source-list__source-slide"
                        onFocusCapture={() => handleSourceFocused(index)}
                      >
                        <SourceAnchor
                          focusId={focusId}
                          title={name}
                          size="large"
                          isSelected={selectedSources.includes(id)}
                          onClick={() => onToggleSource(id)}
                        />
                      </div>
                    ))}
                </HorizontalFocusGroup>
              </div>
            </div>

            <HorizontalFocusGroup className="download-game-modal__source-list__sort-options">
              <DropdownSelect
                value={selectedSortOption}
                options={DOWNLOAD_SORT_OPTIONS}
                onValueChange={onSelectedSortOptionChange}
                leadingIcon={<SortAscendingIcon size={22} />}
                ariaLabel="Sort options"
                className="download-game-modal__source-list__sort-options-select"
              />
            </HorizontalFocusGroup>
          </HorizontalFocusGroup>
        </>
      )}

      <div className="download-game-modal__source-list__options">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={optionsTransitionKey}
            className="download-game-modal__source-list__options-transition"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{
              opacity: { duration: 0.18, ease: "easeOut" },
              y: { duration: 0.18, ease: "easeOut" },
            }}
          >
            {isSourceListLoading &&
              Array.from({ length: 5 }, (_, index) => (
                <DownloadSourceOptionSkeleton
                  key={`download-source-option-skeleton-${index}`}
                />
              ))}

            {showStructuralEmptyState && (
              <EmptyState
                className="download-game-modal__source-list-empty-state"
                icon={<MagnifyingGlassIcon size={32} weight="bold" />}
                title={t("No download options")}
                description={t(
                  "Open Settings to review your download sources and look for more options."
                )}
                actions={
                  <Button
                    focusId={DOWNLOAD_GAME_EMPTY_STATE_SETTINGS_BUTTON_ID}
                    stealFocusOnAppear
                    onClick={handleOpenSettings}
                  >
                    {t("Open Settings")}
                  </Button>
                }
              />
            )}

            {showSearchEmptyState && (
              <EmptyState
                className="download-game-modal__source-list-empty-state"
                icon={<MagnifyingGlassIcon size={32} weight="bold" />}
                title={t('No results for "{{query}}"', {
                  query: searchQueryPreview,
                })}
                description={t(
                  "Try another search or clear it to browse all available download options."
                )}
                actions={
                  <Button onClick={handleClearSearch}>
                    {t("Clear search")}
                  </Button>
                }
              />
            )}

            {showSteamOption && (
              <SteamDownloadOption
                title={steamOption.title}
                label={t("download_on_steam", { ns: "game_details" })}
                stealFocusOnAppear
                focusNavigationOverrides={
                  firstSourceFocusId && !hasStructuralEmptyState
                    ? {
                        up: {
                          type: "item",
                          itemId: firstSourceFocusId,
                        },
                      }
                    : undefined
                }
                onSelect={steamOption.onSelect}
              />
            )}

            {showEpicOption && (
              <EpicDownloadOption
                title={epicOption.title}
                label={t("download_on_epic", { ns: "game_details" })}
                onSelect={epicOption.onSelect}
                stealFocusOnAppear={!showSteamOption}
              />
            )}

            {showGogOption && (
              <GogDownloadOption
                title={gogOption.title}
                label="Download on GOG"
                onSelect={gogOption.onSelect}
                stealFocusOnAppear={!showSteamOption && !showEpicOption}
              />
            )}

            {hasOfficialOption &&
              showDownloadOptions &&
              sortedDownloadOptions.length > 0 && (
                <div className="download-game-modal__source-list__separator" />
              )}

            {showDownloadOptions &&
              sortedDownloadOptions.map((option, index) => (
                <DownloadSourceOption
                  key={option.id}
                  option={
                    localDownloadSourceNameById.has(option.downloadSourceId)
                      ? {
                          ...option,
                          downloadSourceName:
                            localDownloadSourceNameById.get(
                              option.downloadSourceId
                            ) ?? option.downloadSourceName,
                        }
                      : option
                  }
                  stealFocusOnAppear={false}
                  focusNavigationOverrides={
                    index === 0 && !hasOfficialOption && firstSourceFocusId
                      ? {
                          up: {
                            type: "item",
                            itemId: firstSourceFocusId,
                          },
                        }
                      : undefined
                  }
                  onSelect={() => onSelectOption(option)}
                />
              ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </VerticalFocusGroup>
  );
}
