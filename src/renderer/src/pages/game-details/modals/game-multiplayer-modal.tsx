import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@renderer/components";
import { Users, Gamepad2 } from "lucide-react";
import type { GameFixStatus, GameShop } from "@types";
import { GameOnlineFixTab } from "./game-online-fix-tab";
import { GameRemotePlayTab } from "./game-remote-play-tab";
import "./game-multiplayer-modal.scss";

interface GameMultiplayerModalProps {
  visible: boolean;
  shop: GameShop;
  objectId: string;
  gameTitle: string;
  remotePlaySupported: boolean | null;
  onClose: () => void;
}

export function GameMultiplayerModal({
  visible,
  shop,
  objectId,
  gameTitle,
  remotePlaySupported,
  onClose,
}: Readonly<GameMultiplayerModalProps>) {
  const { t } = useTranslation("game_multiplayer");
  const [activeTab, setActiveTab] = useState<"fixes" | "remote-play">("fixes");
  const [status, setStatus] = useState<GameFixStatus | null>(null);

  const refreshStatus = useCallback(() => {
    void window.electron
      .getGameFixStatus(shop, objectId)
      .then(setStatus)
      .catch(() => {});
  }, [shop, objectId]);

  useEffect(() => {
    if (visible) {
      refreshStatus();
    }
  }, [visible, refreshStatus]);

  return (
    <Modal
      visible={visible}
      title={t("modal_title", { title: gameTitle })}
      onClose={onClose}
    >
      <div className="game-multiplayer-modal">
        <div className="game-multiplayer-modal__tabs">
          <button
            type="button"
            className={`game-multiplayer-modal__tab-button ${
              activeTab === "fixes"
                ? "game-multiplayer-modal__tab-button--active"
                : ""
            }`}
            onClick={() => setActiveTab("fixes")}
          >
            <Users size={16} />
            {t("tab_fixes")}
          </button>

          <button
            type="button"
            className={`game-multiplayer-modal__tab-button ${
              activeTab === "remote-play"
                ? "game-multiplayer-modal__tab-button--active"
                : ""
            }`}
            onClick={() => setActiveTab("remote-play")}
          >
            <Gamepad2 size={16} />
            {t("tab_remote_play")}
          </button>
        </div>

        {activeTab === "fixes" ? (
          <GameOnlineFixTab
            shop={shop}
            objectId={objectId}
            gameTitle={gameTitle}
            status={status}
            onRefreshStatus={refreshStatus}
          />
        ) : (
          <GameRemotePlayTab
            key={`${shop}:${objectId}`}
            steamAppId={shop === "steam" ? objectId : null}
            supported={remotePlaySupported}
          />
        )}
      </div>
    </Modal>
  );
}
