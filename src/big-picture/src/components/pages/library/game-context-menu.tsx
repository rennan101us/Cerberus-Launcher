import type { LibraryGame } from "@types";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { ContextMenu } from "../../common";
import { buildLibraryGameContextMenuItems } from "./game-context-menu-items";

interface LibraryGameContextMenuProps {
  game: LibraryGame | null;
  visible: boolean;
  position: { x: number; y: number };
  restoreFocusId?: string | null;
  isFavoriteLoading?: boolean;
  isBacklogLoading?: boolean;
  isRunning?: boolean;
  onClose: () => void;
  onLaunchOrDownload: (game: LibraryGame) => Promise<void> | void;
  onCloseGame?: (game: LibraryGame) => Promise<void> | void;
  onToggleFavorite: (game: LibraryGame) => Promise<void> | void;
  onToggleBacklog?: (game: LibraryGame) => Promise<void> | void;
  onViewAchievements?: (game: LibraryGame) => void;
  onShare?: (game: LibraryGame) => void;
  onOptions?: (game: LibraryGame) => void;
  onUninstall?: (game: LibraryGame) => void;
  onRemoveFromLibrary?: (game: LibraryGame) => void;
}

export function LibraryGameContextMenu({
  game,
  visible,
  position,
  restoreFocusId = null,
  isFavoriteLoading = false,
  isBacklogLoading = false,
  isRunning = false,
  onClose,
  onLaunchOrDownload,
  onCloseGame,
  onToggleFavorite,
  onToggleBacklog,
  onViewAchievements,
  onShare,
  onOptions,
  onUninstall,
  onRemoveFromLibrary,
}: Readonly<LibraryGameContextMenuProps>) {
  const { t } = useTranslation("big_picture");
  const items = useMemo(() => {
    if (!game) return [];

    return buildLibraryGameContextMenuItems(
      game,
      {
        onLaunchOrDownload,
        onCloseGame,
        isRunning,
        onToggleFavorite,
        onToggleBacklog,
        isBacklogLoading,
        onViewAchievements,
        onShare,
        onOptions,
        onUninstall,
        onRemoveFromLibrary,
      },
      isFavoriteLoading,
      t
    );
  }, [
    game,
    isFavoriteLoading,
    isBacklogLoading,
    isRunning,
    onCloseGame,
    onLaunchOrDownload,
    onOptions,
    onRemoveFromLibrary,
    onShare,
    onToggleFavorite,
    onToggleBacklog,
    onUninstall,
    onViewAchievements,
    t,
  ]);

  if (!game) {
    return null;
  }

  return (
    <ContextMenu
      ariaLabel="Game context menu"
      items={items}
      visible={visible}
      position={position}
      onClose={onClose}
      restoreFocusId={restoreFocusId}
    />
  );
}
