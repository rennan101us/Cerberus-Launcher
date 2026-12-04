import type { CatalogueSearchResult } from "@types";
import {
  AppleLogoIcon,
  DesktopIcon,
  GameControllerIcon,
} from "@phosphor-icons/react";
import cn from "classnames";
import { useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { FocusItem, SourceAnchor, Typography } from "../../components";
import { getBigPictureGameDetailsPath } from "../../helpers";
import type { FocusOverrides } from "../../services";
import { getCatalogueCardFocusId } from "./navigation";

function getCataloguePlatformBadge(game: CatalogueSearchResult): {
  label: string;
  icon: ReactNode;
} {
  const shop = String(game.shop ?? "").toLowerCase();
  const singlePlatform =
    typeof game.platform === "string" ? game.platform.trim() : "";
  const platforms = Array.isArray((game as { platforms?: string[] }).platforms)
    ? ((game as { platforms?: string[] }).platforms ?? [])
    : [];
  const firstPlatform = singlePlatform || platforms[0]?.trim() || "";
  const lowerPlatform = firstPlatform.toLowerCase();

  if (shop === "nxnative" || lowerPlatform.includes("switch")) {
    return {
      label: lowerPlatform.includes("2") ? "Switch 2" : "Switch",
      icon: <GameControllerIcon size={12} weight="fill" />,
    };
  }

  if (shop === "macos" || shop === "mac-native" || lowerPlatform.includes("mac")) {
    return {
      label: "macOS",
      icon: <AppleLogoIcon size={12} weight="fill" />,
    };
  }

  if (shop === "launchbox" || firstPlatform) {
    return {
      label: firstPlatform || "Clássico",
      icon: <GameControllerIcon size={12} weight="fill" />,
    };
  }

  return {
    label: "PC",
    icon: <DesktopIcon size={12} weight="fill" />,
  };
}

type DownloadSourceSize = "small" | "medium" | "large";

export interface CatalogueContextMenuTarget {
  shop: string;
  objectId: string;
  title: string;
  coverImageUrl?: string | null;
  libraryImageUrl?: string | null;
  iconUrl?: string | null;
}

export type CatalogueOpenContextMenuHandler = (
  target: CatalogueContextMenuTarget,
  position: { x: number; y: number },
  restoreFocusId: string
) => void;

export interface CatalogueCardProps {
  game: CatalogueSearchResult;
  navigationOverrides?: FocusOverrides;
  cardOrientation?: "horizontal" | "vertical";
  onOpenContextMenu?: CatalogueOpenContextMenuHandler;
}

interface CatalogueCardShellProps extends CatalogueCardProps {
  className?: string;
  imageClassName?: string;
  bodyClassName?: string;
  downloadSourcesClassName?: string;
  imageContent: ReactNode;
  downloadSourceLimit?: number;
  downloadSourceSize?: DownloadSourceSize;
  renderEmptyDownloadSources?: boolean;
}

export function CatalogueCardShell({
  game,
  navigationOverrides,
  onOpenContextMenu,
  className,
  imageClassName,
  bodyClassName,
  downloadSourcesClassName,
  imageContent,
  downloadSourceLimit = 3,
  downloadSourceSize = "medium",
  renderEmptyDownloadSources = false,
}: Readonly<CatalogueCardShellProps>) {
  const navigate = useNavigate();

  const uniqueDownloadSources = useMemo(() => {
    return Array.from(new Set(game.downloadSources));
  }, [game.downloadSources]);

  const visibleDownloadSources = uniqueDownloadSources.slice(
    0,
    downloadSourceLimit
  );
  const hiddenDownloadSourcesCount = Math.max(
    0,
    uniqueDownloadSources.length - visibleDownloadSources.length
  );

  const gamePath = getBigPictureGameDetailsPath({
    shop: game.shop,
    objectId: game.objectId,
    title: game.title,
  });
  const platformBadge = useMemo(() => getCataloguePlatformBadge(game), [game]);

  const focusId = getCatalogueCardFocusId(game.id);
  const openMenuAt = (x: number, y: number) => {
    onOpenContextMenu?.(
      {
        shop: game.shop,
        objectId: game.objectId,
        title: game.title,
        libraryImageUrl: game.libraryImageUrl ?? null,
      },
      { x, y },
      focusId
    );
  };

  return (
    <FocusItem
      id={focusId}
      actions={{
        primary: () => navigate(gamePath),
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
      navigationOverrides={navigationOverrides}
      asChild
    >
      <div
        data-focus-id={focusId}
        className={cn("catalogue-card", className)}
        onContextMenu={(event) => {
          if (!onOpenContextMenu) return;
          event.preventDefault();
          openMenuAt(event.clientX, event.clientY);
        }}
      >
        <button
          type="button"
          className={cn("catalogue-card__image", imageClassName)}
          onClick={() => navigate(gamePath)}
        >
          <span className="catalogue-card__platform-badge">
            {platformBadge.icon}
            <span>{platformBadge.label}</span>
          </span>
          {imageContent}
        </button>

        <div className={cn("catalogue-card__body", bodyClassName)}>
          <div className="catalogue-card__content">
            <div className="catalogue-card__content__title">
              <Typography
                variant="label"
                className="catalogue-card__content__title-text"
              >
                {game.title}
              </Typography>
            </div>

            <div className="catalogue-card__content__genres">
              <Typography
                variant="body"
                className="catalogue-card__content__genres-text"
              >
                {game.genres.slice(0, 3).join(", ")}
              </Typography>
            </div>
          </div>

          {uniqueDownloadSources.length > 0 || renderEmptyDownloadSources ? (
            <div
              className={cn(
                "catalogue-card__download-sources",
                downloadSourcesClassName,
                uniqueDownloadSources.length === 0 &&
                  "catalogue-card__download-sources--empty"
              )}
            >
              {visibleDownloadSources.map((source) => (
                <SourceAnchor
                  key={source}
                  title={source}
                  size={downloadSourceSize}
                />
              ))}

              {hiddenDownloadSourcesCount > 0 ? (
                <SourceAnchor
                  title={`+${hiddenDownloadSourcesCount}`}
                  size={downloadSourceSize}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </FocusItem>
  );
}
