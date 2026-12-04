import cn from "classnames";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PlusIcon } from "@phosphor-icons/react";
import type { MacNativeCatalogueItem } from "@types";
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

export function MacNativeBigPictureView({
  sortBy = "popularity",
  sortOrder = "desc",
  cardOrientation = "horizontal",
  onOpenContextMenu,
}: Readonly<{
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
  const [items, setItems] = useState<MacNativeCatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const res = await window.electron?.macNativeGetCatalogue?.(force);
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const filtered = useMemo(() => {
    const base = titleQuery
      ? items.filter((i) => i.title.toLowerCase().includes(titleQuery))
      : [...items];
    const sorted = [...base];
    const dir = sortOrder === "asc" ? 1 : -1;
    if (sortBy === "alphabetical" || sortBy === "title_asc" || sortBy === "title") {
      sorted.sort((a, b) => a.title.localeCompare(b.title) * dir);
    } else if (sortBy === "title_desc") {
      sorted.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortBy === "releaseDate" || sortBy === "newest" || sortBy === "release_date") {
      if (sortOrder === "asc") {
        sorted.reverse();
      }
    } else if (sortBy === "hydraScore" || sortBy === "highest_rated") {
      sorted.sort(
        (a, b) => ((a.sources?.length ?? 0) - (b.sources?.length ?? 0)) * dir
      );
    } else if (sortBy === "lowest_rated") {
      sorted.sort((a, b) => (a.sources?.length ?? 0) - (b.sources?.length ?? 0));
    } else if (sortBy === "popularity" && sortOrder === "asc") {
      sorted.reverse();
    }
    return sorted;
  }, [items, titleQuery, sortBy, sortOrder]);

  const handleAddToLibrary = useCallback(
    async (item: MacNativeCatalogueItem) => {
      try {
        await window.electron.addGameToLibrary(
          "mac_native",
          item.objectId,
          item.title,
          "macOS Native"
        );
        await updateLibrary();
        showSuccessToast(`${item.title} adicionado à biblioteca`);
      } catch {
        showErrorToast("Erro ao adicionar jogo");
      }
    },
    [showErrorToast, showSuccessToast, updateLibrary]
  );

  if (!loading && filtered.length === 0) {
    return (
      <EmptyState
        title="Nenhum jogo macOS encontrado"
        description="Tente outro termo de busca ou atualize o catálogo."
      />
    );
  }

  return (
    <GridFocusGroup
      regionId="catalogue-macos-grid"
      className={cn("catalogue-grid", {
        "catalogue-grid--vertical": cardOrientation === "vertical",
      })}
    >
      {filtered.map((item) => {
        const focusId = `catalogue-macos-${item.objectId}`;
        const detailsPath = getBigPictureGameDetailsPath({
          shop: "mac_native",
          objectId: item.objectId,
          title: item.title,
        });
        const openMenuAt = (x: number, y: number) => {
          onOpenContextMenu?.(
            {
              shop: "mac_native",
              objectId: item.objectId,
              title: item.title,
              coverImageUrl: item.coverUrl ?? null,
              libraryImageUrl: item.coverUrl ?? null,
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
              secondary: () => void handleAddToLibrary(item),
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
                    shop: "mac_native",
                    objectId: item.objectId,
                    title: item.title,
                    coverImageUrl: item.coverUrl,
                    libraryImageUrl: item.coverUrl,
                  }}
                  title={item.title}
                  orientation={cardOrientation}
                />
              </div>
              <div className="catalogue-card__body">
                <Typography variant="h5">{item.title}</Typography>
                <Typography color="secondary">
                  macOS Nativo{item.version ? ` · v${item.version}` : ""}
                  {item.fileSize ? ` · ${item.fileSize}` : ""}
                </Typography>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 6 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {item.sources?.slice(0, 2).map((src) => (
                      <SourceAnchor
                        key={src.source}
                        title={src.sourceLabel}
                        size="small"
                      />
                    ))}
                  </div>
                  <Button
                    focusId={`catalogue-macos-add-${item.objectId}`}
                    variant="secondary"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleAddToLibrary(item);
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
