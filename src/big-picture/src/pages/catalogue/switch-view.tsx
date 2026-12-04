import cn from "classnames";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PlusIcon } from "@phosphor-icons/react";
import type { NxCompatibleGame, SwitchGeneration } from "@types";
import {
  Button,
  EmptyState,
  FocusItem,
  GridFocusGroup,
  SourceAnchor,
  Typography,
} from "../../components";
import { getBigPictureGameDetailsPath } from "../../helpers";
import { useBigPictureToast, useLibrary } from "../../hooks";
import { CatalogueCoverImage } from "./cover-image";
import type { CatalogueOpenContextMenuHandler } from "./card-shell";

export function SwitchBigPictureView({
  generation,
  sortBy = "popularity",
  sortOrder = "desc",
  cardOrientation = "horizontal",
  onOpenContextMenu,
}: Readonly<{
  generation: SwitchGeneration;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  cardOrientation?: "horizontal" | "vertical";
  onOpenContextMenu?: CatalogueOpenContextMenuHandler;
}>) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const titleQuery = (searchParams.get("title") ?? "").trim().toLowerCase();
  const { updateLibrary } = useLibrary();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [games, setGames] = useState<NxCompatibleGame[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electron?.nxGetCompatibleGames?.(false);
      const all = Array.isArray(res?.games) ? res.games : [];
      setGames(all.filter((g) => g.generation === generation));
    } catch {
      setGames([]);
    } finally {
      setLoading(false);
    }
  }, [generation]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const base = titleQuery
      ? games.filter((g) => g.title.toLowerCase().includes(titleQuery))
      : [...games];
    const sorted = [...base];
    const dir = sortOrder === "asc" ? 1 : -1;
    if (sortBy === "alphabetical" || sortBy === "title_asc" || sortBy === "title") {
      sorted.sort((a, b) => a.title.localeCompare(b.title) * dir);
    } else if (sortBy === "title_desc") {
      sorted.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortBy === "releaseDate" || sortBy === "newest" || sortBy === "release_date") {
      sorted.sort(
        (a, b) => ((a.addedTimestamp ?? 0) - (b.addedTimestamp ?? 0)) * dir
      );
    } else if (sortBy === "hydraScore" || sortBy === "highest_rated") {
      sorted.sort(
        (a, b) =>
          ((a.cloudSources?.length ?? 0) - (b.cloudSources?.length ?? 0)) * dir
      );
    } else if (sortBy === "lowest_rated") {
      sorted.sort(
        (a, b) => (a.cloudSources?.length ?? 0) - (b.cloudSources?.length ?? 0)
      );
    } else if (sortBy === "popularity" && sortOrder === "asc") {
      sorted.reverse();
    }
    return sorted;
  }, [games, titleQuery, sortBy, sortOrder]);

  const handleAddToLibrary = useCallback(
    async (game: NxCompatibleGame) => {
      try {
        await window.electron.addGameToLibrary(
          generation,
          game.titleId,
          game.title,
          generation === "switch2" ? "Nintendo Switch 2" : "Nintendo Switch"
        );
        await updateLibrary();
        showSuccessToast(`${game.title} adicionado à biblioteca`);
      } catch {
        showErrorToast("Erro ao adicionar jogo");
      }
    },
    [generation, showErrorToast, showSuccessToast, updateLibrary]
  );

  if (!loading && filtered.length === 0) {
    return (
      <EmptyState
        title={`Nenhum jogo ${generation === "switch2" ? "Switch 2" : "Switch 1"} encontrado`}
        description="Tente outro termo de busca ou atualize o catálogo nas configurações."
      />
    );
  }

  return (
    <GridFocusGroup
      regionId={`catalogue-${generation}-grid`}
      className={cn("catalogue-grid", {
        "catalogue-grid--vertical": cardOrientation === "vertical",
      })}
    >
      {filtered.map((game) => {
        const focusId = `catalogue-${generation}-${game.titleId}`;
        const detailsPath = getBigPictureGameDetailsPath({
          shop: generation,
          objectId: game.titleId,
          title: game.title,
        });
        const openMenuAt = (x: number, y: number) => {
          onOpenContextMenu?.(
            {
              shop: generation,
              objectId: game.titleId,
              title: game.title,
              coverImageUrl: game.coverUrl ?? null,
              libraryImageUrl: game.coverUrl ?? null,
            },
            { x, y },
            focusId
          );
        };
        return (
          <FocusItem
            key={focusId}
            id={focusId}
            actions={{
              primary: () => navigate(detailsPath),
              secondary: () => void handleAddToLibrary(game),
              press: {
                y: () => {
                  if (!onOpenContextMenu) return false;
                  const el = document.querySelector(`[data-focus-id="${focusId}"]`);
                  const rect = el?.getBoundingClientRect();
                  openMenuAt(
                    rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
                    rect ? rect.top + rect.height / 2 : window.innerHeight / 2
                  );
                  return true;
                },
              },
            }}
            asChild
          >
            <article
              data-focus-id={focusId}
              className={cn("catalogue-card", {
                "catalogue-card--vertical": cardOrientation === "vertical",
              })}
              onClick={() => navigate(detailsPath)}
              onContextMenu={(event) => {
                if (!onOpenContextMenu) return;
                event.preventDefault();
                openMenuAt(event.clientX, event.clientY);
              }}
            >
              <div className="catalogue-card__image">
                <CatalogueCoverImage
                  game={{
                    shop: generation,
                    objectId: game.titleId,
                    title: game.title,
                    coverImageUrl: game.coverUrl,
                    libraryImageUrl: game.coverUrl,
                  }}
                  title={game.title}
                  orientation={cardOrientation}
                />
              </div>
              <div className="catalogue-card__body">
                <Typography variant="h5">{game.title}</Typography>
                <Typography color="secondary">
                  {generation === "switch2" ? "Nintendo Switch 2" : "Nintendo Switch 1"}
                  {game.minRamGB ? ` · ${game.minRamGB}GB RAM` : ""}
                </Typography>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 6 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {game.cloudSources?.slice(0, 2).map((src) => (
                      <SourceAnchor key={src} title={src} size="small" />
                    ))}
                  </div>
                  <Button
                    focusId={`catalogue-${generation}-add-${game.titleId}`}
                    variant="secondary"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleAddToLibrary(game);
                    }}
                  >
                    <PlusIcon size={16} />
                  </Button>
                </div>
              </div>
            </article>
          </FocusItem>
        );
      })}
    </GridFocusGroup>
  );
}
