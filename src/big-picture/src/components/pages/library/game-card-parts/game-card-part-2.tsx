import { getGameCatalogueIdentity } from "@shared";
import { isGameInstalled } from "@renderer/helpers";
import { FocusItem, HorizontalLibraryGameCard } from "../../../common";
import { getBigPictureGameDetailsPath } from "../../../../helpers";
import { memo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { getLibraryFocusListItemId } from "../navigation";
import { ClassicsCoverBadges, useFocusAnimatedCover, useLibraryGameCardPresentation } from "../card-presentation";
import { useNavigationIsFocused } from "../../../../stores";
import { LibraryCatalogueBadge, LibraryGameCardAction } from "./game-card-part-1";
import type { HorizontalLibraryGameListCardProps } from "./game-card-part-1";

export const HorizontalLibraryGameListCard = memo(
  function HorizontalLibraryGameListCard({
  game,
  navigationOverrides,
  contextMenuOpen = false,
  onOpenContextMenu,
}: Readonly<HorizontalLibraryGameListCardProps>) {
  const navigate = useNavigate();
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const {
    userPreferences,
    activeImageSource,
    achievementProgress,
    classicsEmulatorIcon,
    classicsPlatformLabel,
    dominantColor,
    handleCoverImageError,
    logoImageUrl,
    playtimeLabel,
  } = useLibraryGameCardPresentation(game, "horizontal");
  const focusId = getLibraryFocusListItemId(game.id);
  const isFocused = useNavigationIsFocused(focusId);
  const displayCover = useFocusAnimatedCover(activeImageSource, isFocused);
  const displayLogo = useFocusAnimatedCover(logoImageUrl, isFocused);
  const gameDetailsPath = getBigPictureGameDetailsPath({
    ...game,
    ...getGameCatalogueIdentity(game),
  });
  const coverOverlay = (
    <>
      {classicsPlatformLabel != null && (
        <ClassicsCoverBadges
          platformLabel={classicsPlatformLabel}
          emulatorIcon={classicsEmulatorIcon}
        />
      )}
      <LibraryCatalogueBadge game={game} preferences={userPreferences} />
    </>
  );

  const openContextMenuFromRect = (
    rect: DOMRect,
    restoreFocusId: string = focusId
  ) => {
    onOpenContextMenu?.(
      game,
      {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      },
      restoreFocusId
    );
  };

  return (
    <FocusItem
      id={focusId}
      actions={{
        primary: () => navigate(gameDetailsPath),
        press: {
          y: onOpenContextMenu
            ? () => {
                const buttonRect =
                  menuButtonRef.current?.getBoundingClientRect() ?? null;

                if (buttonRect) {
                  openContextMenuFromRect(buttonRect);
                }
              }
            : undefined,
        },
      }}
      navigationOverrides={navigationOverrides}
    >
      <HorizontalLibraryGameCard
        className={[
          "library-focus-list__card",
          game.shop === "launchbox" ? "library-focus-list__card--classics" : "",
          !isGameInstalled(game) ? "library-card--not-installed" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        coverImageUrl={displayCover}
        logoImageUrl={displayLogo || null}
        coverOverlay={coverOverlay}
        gameTitle={game.title}
        subtitle={playtimeLabel}
        progressLabel={achievementProgress.label}
        progressValue={achievementProgress.value}
        progressColor={dominantColor ?? undefined}
        forceHovered={contextMenuOpen}
        onClick={() => navigate(gameDetailsPath)}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpenContextMenu?.(
            game,
            {
              x: event.clientX,
              y: event.clientY,
            },
            focusId
          );
        }}
        action={
          <LibraryGameCardAction
            gameTitle={game.title}
            buttonRef={menuButtonRef}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openContextMenuFromRect(
                event.currentTarget.getBoundingClientRect()
              );
            }}
          />
        }
        onCoverImageError={handleCoverImageError}
      />
    </FocusItem>
  );
});
