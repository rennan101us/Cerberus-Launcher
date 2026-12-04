import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Skeleton, { SkeletonTheme } from "react-loading-skeleton";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Button } from "@renderer/components";
import { getLastArtworkRowIds, getRenderableArtworkUrl, isAnimatedArtworkItem, isArtworkRowSettled, useGameArtworkGrid, useToast, useUserDetails } from "@renderer/hooks";
import type { ArtworkItem } from "@types";
import "../game-artwork-picker.scss";
import { GRID_CONFIG, GAP, MORE_SKELETON_COUNT, INITIAL_SKELETON_COUNT, SCROLL_END_PADDING, ArtworkTile } from "./game-artwork-picker-part-1";
import { ArtworkScrollbar } from "./game-artwork-picker-part-2";
import type { GameArtworkPickerProps } from "./game-artwork-picker-part-1";

export function GameArtworkPicker({
  game,
  lookupIdentity,
  assetType,
  onChanged,
  onSelectArtwork,
  selectionVersion = 0,
  disabled = false,
}: Readonly<GameArtworkPickerProps>) {
  const { t } = useTranslation("sidebar");
  const { t: tProfile } = useTranslation("user_profile");
  const { showErrorToast, showSuccessToast } = useToast();
  const { userDetails } = useUserDetails();
  const scrollId = useId();

  const onError = useCallback(() => {
    showErrorToast(t("steamgriddb_fetch_failed"));
  }, [showErrorToast, t]);

  const onPicked = useCallback(() => {
    showSuccessToast(t("steamgriddb_artwork_updated"));
  }, [showSuccessToast, t]);

  const {
    items,
    currentArtworkId,
    isLoading,
    hasMore,
    isStale,
    hasFailed,
    pendingId,
    loadNextPage,
    reloadSelection,
    reload,
    pick,
  } = useGameArtworkGrid({
    shop: game.shop,
    objectId: game.objectId,
    lookupIdentity,
    assetType,
    enabled: Boolean(userDetails),
    onChanged,
    onError,
    onPicked,
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollContentRef = useRef<HTMLDivElement>(null);
  const selectionVersionRef = useRef(selectionVersion);
  const [containerWidth, setContainerWidth] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);
  const [pendingStaticArtworkId, setPendingStaticArtworkId] = useState<
    number | null
  >(null);
  const [settledArtworkIds, setSettledArtworkIds] = useState<Set<number>>(
    () => new Set()
  );

  const isBusy =
    disabled || pendingId !== null || pendingStaticArtworkId !== null;

  const handleMediaSettled = useCallback((artworkId: number) => {
    setSettledArtworkIds((currentIds) => {
      if (currentIds.has(artworkId)) return currentIds;

      const nextIds = new Set(currentIds);
      nextIds.add(artworkId);
      return nextIds;
    });
  }, []);

  const handlePick = async (item: ArtworkItem) => {
    if (isAnimatedArtworkItem(item)) {
      await pick(item);
      return;
    }

    setPendingStaticArtworkId(item.id);

    try {
      const shouldApplyDirectly = await onSelectArtwork({
        artworkUrl: getRenderableArtworkUrl(item, assetType),
        artworkId: item.id,
      });

      if (shouldApplyDirectly) {
        await pick(item);
      }
    } catch {
      showErrorToast(tProfile("image_process_failure"));
    } finally {
      setPendingStaticArtworkId(null);
    }
  };

  useEffect(() => {
    if (selectionVersionRef.current === selectionVersion) return;

    selectionVersionRef.current = selectionVersion;
    reloadSelection().catch(() => {});
  }, [reloadSelection, selectionVersion]);

  useEffect(() => {
    const element = scrollContentRef.current;
    if (!element) return;

    const observer = new ResizeObserver(([entry]) => {
      setContainerWidth(entry.contentRect.width);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  const { minColumnWidth, aspectRatio, maxColumns } = GRID_CONFIG[assetType];

  const columnsCount = useMemo(() => {
    const fitColumns = Math.max(
      1,
      Math.floor((containerWidth + GAP) / (minColumnWidth + GAP))
    );
    return maxColumns ? Math.min(maxColumns, fitColumns) : fitColumns;
  }, [containerWidth, minColumnWidth, maxColumns]);

  let skeletonCount = 0;
  if (isLoading) {
    skeletonCount = items.length
      ? MORE_SKELETON_COUNT
      : INITIAL_SKELETON_COUNT[assetType];
  }
  const totalCells = items.length + skeletonCount;
  const rowCount = Math.ceil(totalCells / columnsCount);
  const itemRowCount = Math.ceil(items.length / columnsCount);
  const lastArtworkRowIds = useMemo(
    () => getLastArtworkRowIds(items, columnsCount),
    [items, columnsCount]
  );
  const isLastArtworkRowSettled = isArtworkRowSettled(
    lastArtworkRowIds,
    settledArtworkIds
  );

  const rowHeight = useMemo(() => {
    const columnWidth =
      containerWidth > 0
        ? (containerWidth - GAP * (columnsCount - 1)) / columnsCount
        : minColumnWidth;
    return columnWidth * aspectRatio;
  }, [containerWidth, columnsCount, aspectRatio, minColumnWidth]);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    gap: GAP,
    paddingEnd: SCROLL_END_PADDING,
    overscan: 3,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowVirtualizer, rowHeight]);

  const virtualRows = rowVirtualizer.getVirtualItems();
  const lastVirtualRowIndex = virtualRows.at(-1)?.index;

  useEffect(() => {
    if (lastVirtualRowIndex == null) return;
    if (
      lastVirtualRowIndex >= itemRowCount - 1 &&
      hasMore &&
      !isLoading &&
      isLastArtworkRowSettled
    ) {
      loadNextPage();
    }
  }, [
    lastVirtualRowIndex,
    itemRowCount,
    hasMore,
    isLoading,
    isLastArtworkRowSettled,
    loadNextPage,
  ]);

  useEffect(() => {
    setSettledArtworkIds(new Set());
    setIsScrolled(false);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [assetType, game.objectId, game.shop]);

  if (!userDetails) {
    return (
      <div className="game-artwork__hint">
        {t("steamgriddb_sign_in_required")}
      </div>
    );
  }

  const showReload = isStale || hasFailed;
  const isEmpty = !isLoading && items.length === 0;

  return (
    <div className="game-artwork">
      <div className="game-artwork__header">
        <span className="game-artwork__title">
          {t("steamgriddb_section_title")}
        </span>
        <span className="game-artwork__divider" aria-hidden="true" />

        {showReload && (
          <Button
            type="button"
            theme="outline"
            onClick={reload}
            disabled={isBusy}
          >
            {t("steamgriddb_refresh")}
          </Button>
        )}
      </div>

      {isStale && (
        <span className="game-artwork__hint">
          {t("steamgriddb_stale_cache")}
        </span>
      )}

      <SkeletonTheme baseColor="#1c1c1c" highlightColor="#444">
        <div className="game-artwork__scroll-shell">
          <div
            className={`game-artwork__scroll${isEmpty ? " game-artwork__scroll--empty" : ""}`}
            id={scrollId}
            ref={scrollRef}
            onScroll={(event) =>
              setIsScrolled(event.currentTarget.scrollTop > 0)
            }
          >
            <div
              ref={scrollContentRef}
              className="game-artwork__scroll-content"
            >
              <div
                className={`game-artwork__scroll-shadow${isScrolled ? " game-artwork__scroll-shadow--visible" : ""}`}
                aria-hidden="true"
              />
              {rowCount > 0 && (
                <div
                  style={{
                    height: `${rowVirtualizer.getTotalSize()}px`,
                    position: "relative",
                  }}
                >
                  {virtualRows.map((virtualRow) => {
                    const startCell = virtualRow.index * columnsCount;
                    const cellCount = Math.min(
                      columnsCount,
                      totalCells - startCell
                    );

                    return (
                      <div
                        key={virtualRow.key}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          right: 0,
                          transform: `translateY(${virtualRow.start}px)`,
                          display: "grid",
                          gridTemplateColumns: `repeat(${columnsCount}, 1fr)`,
                          gap: `${GAP}px`,
                        }}
                      >
                        {Array.from({ length: cellCount }).map((_, cell) => {
                          const cellIndex = startCell + cell;
                          const item = items[cellIndex];

                          if (!item) {
                            return (
                              <div
                                key={`skeleton-${cellIndex}`}
                                className={`game-artwork__item game-artwork__item--${assetType}`}
                              >
                                <Skeleton
                                  containerClassName="game-artwork__skeleton"
                                  height="100%"
                                  width="100%"
                                />
                              </div>
                            );
                          }

                          return (
                            <ArtworkTile
                              key={item.id}
                              item={item}
                              assetType={assetType}
                              isActive={currentArtworkId === item.id}
                              isBusy={isBusy}
                              isPending={
                                pendingId === item.id ||
                                pendingStaticArtworkId === item.id
                              }
                              isMediaSettled={settledArtworkIds.has(item.id)}
                              onPick={handlePick}
                              onMediaSettled={handleMediaSettled}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}

              {isEmpty && (
                <span className="game-artwork__hint">
                  {t("steamgriddb_no_results")}
                </span>
              )}
            </div>
          </div>
          <ArtworkScrollbar
            scrollRef={scrollRef}
            contentRef={scrollContentRef}
            scrollId={scrollId}
            label={t("steamgriddb_section_title")}
          />
        </div>
      </SkeletonTheme>
    </div>
  );
}
