import { ContextMenuProps } from "../..";
import type { GameCollection } from "@types";
import type { GameContextMenuGame } from "../game-context-menu.types";

export interface GameContextMenuProps extends Omit<ContextMenuProps, "items"> {
  game: GameContextMenuGame;
  onPinToggle?: () => void;
  isPinned?: boolean;
  onCollectionContextMenu?: (
    event: React.MouseEvent<HTMLElement>,
    collection: GameCollection
  ) => void;
}

export const FAVORITES_COLLECTION_ID = "__favorites__";
