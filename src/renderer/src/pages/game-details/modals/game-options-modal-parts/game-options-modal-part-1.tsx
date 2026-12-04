import type { LibraryGame } from "@types";
import type { GameSettingsCategoryId } from "../game-options-modal/types";

export interface GameOptionsModalProps {
  visible: boolean;
  game: LibraryGame;
  onClose: () => void;
  onNavigateHome?: () => void;
  initialCategory?: GameSettingsCategoryId;
}
