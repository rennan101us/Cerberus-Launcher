import { applyLibraryGroupAction, getLibraryGameMembers } from "@shared";
import type { LibraryGame } from "@types";
import { useCallback, useState } from "react";
import { IS_DESKTOP } from "../../../constants";
import { buildGameToastVisualOptions } from "../../../helpers";
import { useBigPictureToast } from "../../../hooks";

export function useLibraryBacklog(updateLibrary: () => Promise<void>) {
  const [backlogLoadingGameId, setBacklogLoadingGameId] = useState<
    string | null
  >(null);
  const { showSuccessToast, showErrorToast } = useBigPictureToast();

  const toggleBacklog = useCallback(
    async (game: LibraryGame) => {
      if (!IS_DESKTOP) return;

      setBacklogLoadingGameId(game.id);

      try {
        const toggle = game.backlog
          ? globalThis.window.electron.removeGameFromBacklog
          : globalThis.window.electron.addGameToBacklog;

        const members = getLibraryGameMembers(game);
        try {
          await applyLibraryGroupAction(members, (member) =>
            toggle(member.shop, member.objectId)
          );
        } finally {
          await updateLibrary();
        }
        globalThis.window.dispatchEvent(new Event("library-update"));
        const toastOptions = await buildGameToastVisualOptions(game);
        showSuccessToast(
          game.backlog ? "Removido do Backlog" : "Adicionado ao Backlog",
          {
            ...toastOptions,
            message: game.backlog
              ? `${game.title} foi removido do seu Backlog.`
              : `${game.title} foi marcado para jogar futuramente.`,
          }
        );
      } catch {
        const toastOptions = await buildGameToastVisualOptions(game);
        showErrorToast("Erro ao atualizar Backlog", {
          ...toastOptions,
          message: `Não foi possível atualizar ${game.title} agora.`,
        });
      } finally {
        setBacklogLoadingGameId(null);
      }
    },
    [showErrorToast, showSuccessToast, updateLibrary]
  );

  return {
    backlogLoadingGameId,
    toggleBacklog,
  };
}
