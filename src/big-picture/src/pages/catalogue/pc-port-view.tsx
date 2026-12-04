import cn from "classnames";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PlusIcon } from "@phosphor-icons/react";
import type { PcPortCatalogueItem } from "@types";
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
import { useCatalogueGridNavigation } from "./use-catalogue-grid-navigation";

export function PcPortBigPictureView({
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
  const [items, setItems] = useState<PcPortCatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const res = force
        ? await window.electron?.syncPcPortCatalogue?.()
        : await window.electron?.getPcPortCatalogue?.();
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
      ? items.filter(
          (i) =>
            i.title.toLowerCase().includes(titleQuery) ||
            i.normalizedTitle.includes(titleQuery)
        )
      : [...items];
    const sorted = [...base];
    const dir = sortOrder === "asc" ? 1 : -1;
    if (
      sortBy === "alphabetical" ||
      sortBy === "title_asc" ||
      sortBy === "title"
    ) {
      sorted.sort((a, b) => a.title.localeCompare(b.title) * dir);
    } else if (sortBy === "title_desc") {
      sorted.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortBy === "popularity" && sortOrder === "asc") {
      sorted.reverse();
    } else {
      sorted.sort((a, b) => {
        const diff =
          (b.compatibleUris.length > 0 ? 1 : 0) -
          (a.compatibleUris.length > 0 ? 1 : 0);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      });
    }
    return sorted;
  }, [items, titleQuery, sortBy, sortOrder]);

  const handleAddToLibrary = useCallback(
    async (item: PcPortCatalogueItem) => {
      try {
        await window.electron.addGameToLibrary(
          "pc_port",
          item.id,
          item.title,
          "PC-Port"
        );
        await updateLibrary();
        showSuccessToast(`${item.title} adicionado à biblioteca`);
      } catch {
        showErrorToast("Erro ao adicionar jogo");
      }
    },
    [showErrorToast, showSuccessToast, updateLibrary]
  );

  const pcPortFocusIds = useMemo(
    () => filtered.map((item) => `catalogue-pc-port-${item.id}`),
    [filtered]
  );
  const gridOverridesById = useCatalogueGridNavigation(
    pcPortFocusIds,
    "catalogue-pc-port-grid"
  );

  if (!loading && filtered.length === 0) {
    return (
      <EmptyState
        title="Nenhum PC-Port encontrado"
        description="Adicione ou sincronize a fonte Exclusive Repacks em Configurações → Fontes de Download."
      />
    );
  }

  return (
    <GridFocusGroup
      regionId="catalogue-pc-port-grid"
      className={cn("catalogue-grid", {
        "catalogue-grid--vertical": cardOrientation === "vertical",
      })}
    >
      {filtered.map((item) => {
        const focusId = `catalogue-pc-port-${item.id}`;
        const detailsPath = getBigPictureGameDetailsPath({
          shop: "pc_port",
          objectId: item.id,
          title: item.title,
        });
        const openMenuAt = (x: number, y: number) => {
          onOpenContextMenu?.(
            {
              shop: "pc_port",
              objectId: item.id,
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
            navigationOverrides={gridOverridesById[focusId]}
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
                    shop: "pc_port",
                    objectId: item.id,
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
                  PC-Port{item.version ? ` · ${item.version}` : ""}
                  {item.fileSize ? ` · ${item.fileSize}` : ""}
                </Typography>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginTop: 6,
                  }}
                >
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <SourceAnchor
                      title={item.sourceName || "Exclusive Repacks"}
                      size="small"
                    />
                  </div>
                  <Button
                    focusId={`catalogue-pc-port-add-${item.id}`}
                    focusable={false}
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
