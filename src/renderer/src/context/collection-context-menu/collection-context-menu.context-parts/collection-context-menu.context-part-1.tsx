import { createContext, useContext } from "react";
import type { GameCollection } from "@types";

export interface CollectionContextMenuContextValue {
  openCollectionContextMenu: (
    event: React.MouseEvent<HTMLElement>,
    collection: GameCollection
  ) => void;
  isCollectionContextMenuOrModalOpen: boolean;
}

export const CollectionContextMenuContext =
  createContext<CollectionContextMenuContextValue | null>(null);

export const useCollectionContextMenu = () => {
  const ctx = useContext(CollectionContextMenuContext);

  if (!ctx) {
    throw new Error(
      "useCollectionContextMenu must be used within CollectionContextMenuProvider"
    );
  }

  return ctx;
};

export interface CollectionContextMenuProviderProps {
  children: React.ReactNode;
}
