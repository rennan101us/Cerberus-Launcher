import type { LibraryGame } from "@types";
import { type RemoveFilesTarget } from "@shared";

export const UNINSTALL_MODAL_CANCEL_ID = "bp-game-uninstall-cancel-btn";

export function formatUninstallMb(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return "< 0.1 MB";
  return `${mb.toFixed(1)} MB`;
}

export function getConfirmationConfig(
  pendingAction: DangerAction,
  game: LibraryGame,
  pendingRemoveFilesTarget: RemoveFilesTarget | null,
  t: (key: string, options?: Record<string, unknown>) => string,
  handleRemoveFromLibrary: () => Promise<void>,
  handleResetAchievements: () => Promise<void>,
  handleRemoveFiles: () => Promise<void>
) {
  switch (pendingAction) {
    case "remove-from-library":
      return {
        title: t("remove_from_library"),
        description: t("remove_from_library_description", { game: game.title }),
        confirmLabel: t("remove_from_library"),
        onConfirm: handleRemoveFromLibrary,
      };
    case "reset-achievements":
      return {
        title: t("reset_achievements"),
        description: t(
          game.shop === "steam"
            ? "reset_achievements_steam_description"
            : "reset_achievements_souvenirs_description",
          { game: game.title }
        ),
        confirmLabel: t("reset_achievements"),
        onConfirm: handleResetAchievements,
      };
    case "remove-files":
      if (pendingRemoveFilesTarget?.kind === "steam") {
        return {
          title: t("remove_game_files_steam_title"),
          description: t("remove_game_files_steam_description", {
            game: pendingRemoveFilesTarget.game.title,
          }),
          confirmLabel: t("remove_game_files_steam_confirm"),
          onConfirm: handleRemoveFiles,
        };
      }
      return {
        title: t("remove_game_files"),
        description: t("remove_game_files_description", {
          game: pendingRemoveFilesTarget?.game.title ?? game.title,
        }),
        confirmLabel: t("remove_game_files"),
        onConfirm: handleRemoveFiles,
      };
  }
}

export const GAME_DANGER_ZONE_PRIMARY_CONTROL_ID =
  "game-danger-zone-primary-control";

export interface GameDangerZoneSettingsTabProps {
  game: LibraryGame;
  removeFilesGame?: LibraryGame;
  onClose: () => void;
}

export type DangerAction =
  | "remove-from-library"
  | "reset-achievements"
  | "remove-files";
