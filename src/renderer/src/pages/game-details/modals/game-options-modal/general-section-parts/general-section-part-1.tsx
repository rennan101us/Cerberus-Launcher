import { type ReactNode } from "react";
import type { LibraryGame } from "@types";

export function ButtonLabel({ children }: Readonly<{ children: ReactNode }>) {
  return <span className="game-options-modal__button-label">{children}</span>;
}

export interface ClassicsDiscSectionProps {
  game: LibraryGame;
}
