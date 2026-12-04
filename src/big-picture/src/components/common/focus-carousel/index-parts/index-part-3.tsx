import { useCallback, useEffect, useState } from "react";
import type { MouseEventHandler } from "react";
import { useDominantColor } from "../../../../hooks";
import { HorizontalStoreGameCard } from "../../horizontal-store-game-card";
import { VerticalGameCard } from "../../vertical-game-card";
import { VerticalStoreGameCard } from "../../vertical-store-game-card";
import { getGameCoverImageSource, getGameIdentityKey } from "../../../../helpers";
import { useResilientGameCover } from "../../../../helpers/resilient-cover-image";
import { ClassicsCoverBadges, ClassicsVerticalCoverMedia, useFocusAnimatedCover, useLibraryGameCardPresentation } from "../../../pages/library/card-presentation";
import { getFadeSide, useFadePresence } from "./index-part-2";
import type { EmblaApi, FadeSide, FocusCarouselGame, FocusCarouselCardMode } from "./index-part-1";

export function useCarouselFade(showRightFade: boolean, emblaApi: EmblaApi) {
  const [fadeSide, setFadeSide] = useState<FadeSide | null>(null);

  const syncFadeSide = useCallback(() => {
    const next = getFadeSide(emblaApi, showRightFade);
    setFadeSide((prev) => (prev === next ? prev : next));
  }, [emblaApi, showRightFade]);

  useEffect(() => {
    syncFadeSide();

    if (!emblaApi) return;

    emblaApi.on("init", syncFadeSide);
    emblaApi.on("reInit", syncFadeSide);
    emblaApi.on("select", syncFadeSide);
    emblaApi.on("settle", syncFadeSide);

    return () => {
      emblaApi.off("init", syncFadeSide);
      emblaApi.off("reInit", syncFadeSide);
      emblaApi.off("select", syncFadeSide);
      emblaApi.off("settle", syncFadeSide);
    };
  }, [emblaApi, syncFadeSide]);

  return useFadePresence(fadeSide);
}

export function useCarouselControls(emblaApi: EmblaApi) {
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const syncControls = useCallback(() => {
    const nextPrev = emblaApi?.canScrollPrev() ?? false;
    const nextNext = emblaApi?.canScrollNext() ?? false;
    setCanScrollPrev((prev) => (prev === nextPrev ? prev : nextPrev));
    setCanScrollNext((prev) => (prev === nextNext ? prev : nextNext));
  }, [emblaApi]);

  useEffect(() => {
    syncControls();

    if (!emblaApi) return;

    emblaApi.on("init", syncControls);
    emblaApi.on("reInit", syncControls);
    emblaApi.on("select", syncControls);
    emblaApi.on("settle", syncControls);

    return () => {
      emblaApi.off("init", syncControls);
      emblaApi.off("reInit", syncControls);
      emblaApi.off("select", syncControls);
      emblaApi.off("settle", syncControls);
    };
  }, [emblaApi, syncControls]);

  return {
    canScrollPrev,
    canScrollNext,
  };
}

export function FocusCarouselCard({
  game,
  cardMode,
  cardVariant,
  isFocused = false,
  onClick,
  onContextMenu,
}: Readonly<{
  game: FocusCarouselGame;
  cardMode: FocusCarouselCardMode;
  cardVariant: "vertical" | "horizontal";
  isFocused?: boolean;
  onClick?: () => void;
  onContextMenu?: MouseEventHandler<HTMLElement>;
}>) {
  const libraryPresentation = useLibraryGameCardPresentation(game, "vertical");
  const coverImageUrl =
    libraryPresentation.activeImageSource ?? getGameCoverImageSource(game);
  const isClassicsGame = game.shop === "launchbox";
  const libraryCoverSource = coverImageUrl;
  const displayLibraryCover = useFocusAnimatedCover(
    libraryCoverSource,
    isFocused
  );
  const defaultLibraryDominantColor = useDominantColor(
    cardMode === "library" ? (coverImageUrl ?? null) : null
  );

  if (cardMode === "library") {
    const coverMedia =
      isClassicsGame &&
      displayLibraryCover &&
      !libraryPresentation.isChosenCoverActive ? (
        <ClassicsVerticalCoverMedia
          imageUrl={displayLibraryCover}
          gameTitle={game.title}
          onImageError={libraryPresentation.handleCoverImageError}
        />
      ) : null;
    const coverOverlay =
      libraryPresentation.classicsPlatformLabel != null ? (
        <ClassicsCoverBadges
          platformLabel={libraryPresentation.classicsPlatformLabel}
          emulatorIcon={libraryPresentation.classicsEmulatorIcon}
        />
      ) : null;

    return (
      <VerticalGameCard
        className={
          isClassicsGame && cardVariant === "vertical"
            ? "library-focus-grid__card--classics"
            : undefined
        }
        coverImageUrl={displayLibraryCover}
        coverMedia={coverMedia}
        coverOverlay={coverOverlay}
        gameTitle={game.title}
        subtitle={libraryPresentation.playtimeLabel}
        progressLabel={libraryPresentation.achievementProgress.label}
        progressValue={libraryPresentation.achievementProgress.value}
        progressColor={
          (isClassicsGame
            ? libraryPresentation.dominantColor
            : defaultLibraryDominantColor) ?? undefined
        }
        onClick={onClick}
        onContextMenu={onContextMenu}
        onCoverImageError={libraryPresentation.handleCoverImageError}
      />
    );
  }

  const { coverUrl: resilientStoreCoverUrl, onImageError: handleStoreCoverError } =
    useResilientGameCover(game, cardVariant);

  if (cardVariant === "horizontal") {
    return (
      <HorizontalStoreGameCard
        coverImageUrl={resilientStoreCoverUrl}
        gameTitle={game.title}
        downloadSourceCount={game.downloadSources.length}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onCoverImageError={handleStoreCoverError}
      />
    );
  }

  return (
    <VerticalStoreGameCard
      coverImageUrl={resilientStoreCoverUrl}
      gameTitle={game.title}
      downloadSourceCount={game.downloadSources.length}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onCoverImageError={handleStoreCoverError}
    />
  );
}

export function renderStaticSlide(
  game: FocusCarouselGame,
  cardMode: FocusCarouselCardMode,
  cardVariant: "vertical" | "horizontal"
) {
  return (
    <article key={getGameIdentityKey(game)} className="focus-carousel__slide">
      <FocusCarouselCard
        game={game}
        cardMode={cardMode}
        cardVariant={cardVariant}
      />
    </article>
  );
}
