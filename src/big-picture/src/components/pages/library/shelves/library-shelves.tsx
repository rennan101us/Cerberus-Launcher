import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import type { LibraryGame } from "@types";
import {
  buildLibraryShelves,
  getStoredShelvesHidden,
  getStoredShelvesOrder,
} from "@renderer/pages/library/library-shelves-data";
import { FocusCarousel, VerticalFocusGroup } from "../../../common";
import { getBigPictureGameDetailsPath } from "../../../../helpers";

export interface LibraryShelvesProps {
  games: LibraryGame[];
  onOpenContextMenu?: (
    game: LibraryGame,
    position: { x: number; y: number },
    restoreFocusId: string
  ) => void;
}

export function getFirstLibraryShelfItemId(games: LibraryGame[]): string | null {
  const order = getStoredShelvesOrder();
  const hidden = getStoredShelvesHidden();
  const shelves = buildLibraryShelves(games, order, hidden);
  const firstShelf = shelves.find((shelf) => shelf.games.length > 0);
  if (!firstShelf) return null;
  const firstGame = firstShelf.games[0];
  return `bp-shelf-${firstShelf.id}-${firstGame.shop}-${firstGame.objectId}`;
}

export function LibraryShelves({
  games,
  onOpenContextMenu,
}: Readonly<LibraryShelvesProps>) {
  const navigate = useNavigate();

  const shelves = useMemo(() => {
    const order = getStoredShelvesOrder();
    const hidden = getStoredShelvesHidden();
    return buildLibraryShelves(games, order, hidden);
  }, [games]);

  const gamesByKey = useMemo(() => {
    const map = new Map<string, LibraryGame>();
    for (const g of games) {
      map.set(`${g.shop}:${g.objectId}`, g);
    }
    return map;
  }, [games]);

  return (
    <VerticalFocusGroup regionId="bp-library-shelves">
      <div style={{ display: "flex", flexDirection: "column", gap: 32, padding: "8px 0 48px" }}>
        {shelves.map((shelf) => (
          <FocusCarousel
            key={shelf.id}
            title={shelf.label}
            cardMode="library"
            cardVariant="vertical"
            games={shelf.games.map((g) => ({
              ...g,
              libraryImageUrl: g.libraryImageUrl ?? null,
              libraryHeroImageUrl: g.libraryHeroImageUrl ?? null,
              iconUrl: g.iconUrl ?? null,
              logoImageUrl: g.logoImageUrl ?? null,
              logoPosition: g.logoPosition ?? null,
              coverImageUrl: g.coverImageUrl ?? null,
              downloadSources: g.downloadSources ?? [],
            }))}
            regionId={`bp-library-shelf-${shelf.id}`}
            getItemId={(game) =>
              `bp-shelf-${shelf.id}-${game.shop}-${game.objectId}`
            }
            onItemActivate={(game) => {
              navigate(getBigPictureGameDetailsPath(game));
            }}
            onCarouselItemOpenContextMenu={
              onOpenContextMenu
                ? (game, position, restoreFocusId) => {
                    const libraryGame = gamesByKey.get(
                      `${game.shop}:${game.objectId}`
                    );
                    if (libraryGame) {
                      onOpenContextMenu(libraryGame, position, restoreFocusId);
                    }
                  }
                : undefined
            }
            showRightFade
          />
        ))}
      </div>
    </VerticalFocusGroup>
  );
}
