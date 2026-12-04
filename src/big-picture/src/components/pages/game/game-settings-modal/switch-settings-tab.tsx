import { useState } from "react";
import type { LibraryGame } from "@types";
import { SwitchGameSettingsSection } from "@renderer/pages/game-details/modals/game-options-modal/switch-game-settings-section";
import { SwitchPortModal } from "@renderer/pages/game-details/modals/switch-port-modal/switch-port-modal";
import { VerticalFocusGroup } from "../../../common";
import { EmbeddedDesktopPanel } from "./embedded-desktop-panel";
import "./switch-settings-tab.scss";

export const GAME_SWITCH_SETTINGS_PRIMARY_CONTROL_ID =
  "game-switch-settings-primary-control";

interface GameSwitchSettingsTabProps {
  game: LibraryGame;
}

export function GameSwitchSettingsTab({
  game,
}: Readonly<GameSwitchSettingsTabProps>) {
  const [showPortModal, setShowPortModal] = useState(false);

  return (
    <VerticalFocusGroup regionId="game-settings-switch-tab" asChild>
      <div className="bp-switch-settings-tab">
        <EmbeddedDesktopPanel
          focusId={GAME_SWITCH_SETTINGS_PRIMARY_CONTROL_ID}
          actionLabel="Configurar Switch 1/2"
        >
          <SwitchGameSettingsSection
            game={game}
            onOpenPortModal={() => setShowPortModal(true)}
          />
          <SwitchPortModal
            visible={showPortModal}
            managedGamepad
            game={game}
            onClose={() => {
              setShowPortModal(false);
              globalThis.window.dispatchEvent(new Event("library-update"));
            }}
          />
        </EmbeddedDesktopPanel>
      </div>
    </VerticalFocusGroup>
  );
}
