import { useState } from "react";
import {
  PlayIcon,
  VideoIcon,
  LinkExternalIcon,
  GearIcon,
  DownloadIcon,
  CheckIcon,
  TrashIcon,
  StackIcon,
  SlidersIcon,
} from "@primer/octicons-react";
import type { CerberusActionCard } from "@types";

const electron = (globalThis as any).electron;

export interface CerberusActionCardItemProps {
  card: CerberusActionCard;
}

export function CerberusActionCardItem({ card }: Readonly<CerberusActionCardItemProps>) {
  const [isExecuting, setIsExecuting] = useState(false);
  const [actionResult, setActionResult] = useState<{ ok: boolean; message: string } | null>(null);
  const executedMessage = actionResult?.message;
  const completed = actionResult?.ok === true;

  const handleAction = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isExecuting || completed) return;

    if (card.type === "youtube") {
      if (card.data.youtubeId) {
        void electron.openPipVideo?.(card.data.youtubeId, card.title);
      } else if (card.data.youtubeUrl) {
        electron.openExternal?.(card.data.youtubeUrl);
      }
      return;
    }

    if (card.type === "walkthrough") {
      if (card.data.url) {
        electron.openExternal?.(card.data.url);
      }
      return;
    }

    if (card.type === "library-status") {
      void electron.executeAgentAction?.("navigate_library");
      return;
    }

    if (card.data.actionName) {
      setIsExecuting(true);
      try {
        const res = await electron.executeAgentAction?.(
          card.data.actionName,
          card.data.actionPayload
        );
        setActionResult(res?.ok
          ? { ok: true, message: res.message || "Ação concluída com sucesso!" }
          : { ok: false, message: res?.message || res?.error || "Falha ao executar ação." });
      } catch {
        setActionResult({ ok: false, message: "Erro na execução." });
      } finally {
        setIsExecuting(false);
      }
    }
  };

  if (card.type === "youtube") {
    return (
      <div
        className="cerberus-chat__action-card"
        onClick={handleAction}
        title="Clique para abrir no player Picture-in-Picture flutuante"
      >
        {card.data.thumbnailUrl ? (
          <img
            src={card.data.thumbnailUrl}
            alt={card.title}
            className="cerberus-chat__action-thumb"
          />
        ) : (
          <div className="cerberus-chat__action-thumb-placeholder">
            <VideoIcon size={20} />
          </div>
        )}
        <div className="cerberus-chat__action-content">
          <div className="cerberus-chat__action-title">{card.title}</div>
          <div className="cerberus-chat__action-subtitle">
            Assistir no YouTube (PiP)
          </div>
        </div>
        <div className="cerberus-chat__action-play">
          <PlayIcon size={14} />
        </div>
      </div>
    );
  }

  if (card.type === "walkthrough") {
    return (
      <div
        className="cerberus-chat__action-card"
        onClick={handleAction}
        title="Abrir guia tático em site especializado"
      >
        <div className="cerberus-chat__action-thumb-placeholder">
          <LinkExternalIcon size={18} />
        </div>
        <div className="cerberus-chat__action-content">
          <div className="cerberus-chat__action-title">{card.title}</div>
          <div className="cerberus-chat__action-subtitle">
            {card.data.description || "Ver detonado e macetes no navegador"}
          </div>
        </div>
        <div className="cerberus-chat__action-play">
          <LinkExternalIcon size={14} />
        </div>
      </div>
    );
  }

  if (card.type === "crossover-config" || card.type === "controller-preset") {
    const isConfig = card.type === "crossover-config";
    return (
      <div className="cerberus-chat__action-card cerberus-chat__action-card--tool">
        <div className="cerberus-chat__action-thumb-placeholder">
          {isConfig ? <SlidersIcon size={18} /> : <GearIcon size={18} />}
        </div>
        <div className="cerberus-chat__action-content">
          <div className="cerberus-chat__action-title">{card.title}</div>
          <div className="cerberus-chat__action-subtitle">
            {executedMessage || card.data.description}
          </div>
        </div>
        <button
          type="button"
          className="cerberus-chat__action-btn"
          onClick={handleAction}
          disabled={isExecuting || completed}
        >
          {completed ? (
            <CheckIcon size={14} />
          ) : isConfig ? (
            "Aplicar"
          ) : (
            "Mapear"
          )}
        </button>
      </div>
    );
  }

  if (card.type === "library-status") {
    return (
      <div
        className="cerberus-chat__action-card cerberus-chat__action-card--tool cerberus-chat__action-card--library"
        onClick={handleAction}
        title="Clique para abrir sua biblioteca no Cerberus"
      >
        <div className="cerberus-chat__action-thumb-placeholder">
          <StackIcon size={18} />
        </div>
        <div className="cerberus-chat__action-content cerberus-chat__action-content--expand">
          <div className="cerberus-chat__action-title">{card.title}</div>
          <div className="cerberus-chat__action-subtitle cerberus-chat__action-subtitle--expand">
            {card.data.description}
          </div>
        </div>
        <button
          type="button"
          className="cerberus-chat__action-btn"
          onClick={handleAction}
          title="Navegar para a Biblioteca de jogos"
        >
          Abrir
        </button>
      </div>
    );
  }

  // Default: game-action (play, download, port, uninstall, source selection, installer)
  const isUninstall = card.data.actionName === "uninstall_game";
  const isPlay = card.data.actionName === "play" ||
    (card.data.actionName === "open_library_game" && card.data.actionPayload?.play === true);
  const isDownloadSource =
    card.data.actionName === "start_download_from_source" ||
    card.data.actionName === "download";
  const isInstall =
    card.data.actionName === "run_game_installer" ||
    card.data.actionName === "install_crossover_tool";
  const isOpenNav =
    ["open_catalogue_tab", "open_catalogue_game", "open_library_game"].includes(card.data.actionName ?? "") ||
    card.data.actionName === "open_downloads" ||
    card.data.actionName === "open_home" ||
    card.data.actionName === "open_big_picture";

  return (
    <div className="cerberus-chat__action-card cerberus-chat__action-card--game">
      <div className="cerberus-chat__action-thumb-placeholder">
        {isUninstall ? (
          <TrashIcon size={18} />
        ) : isPlay ? (
          <PlayIcon size={18} />
        ) : (
          <DownloadIcon size={18} />
        )}
      </div>
      <div className="cerberus-chat__action-content">
        <div className="cerberus-chat__action-title">{card.title}</div>
        <div className="cerberus-chat__action-subtitle">
          {executedMessage || card.data.description || card.data.status}
        </div>
      </div>
      {card.data.actionName && (
        <button
          type="button"
          className={`cerberus-chat__action-btn ${isUninstall ? "cerberus-chat__action-btn--danger" : ""}`}
          onClick={handleAction}
          disabled={isExecuting || completed}
        >
          {completed ? (
            <CheckIcon size={14} />
          ) : isUninstall ? (
            "Desinstalar"
          ) : isPlay ? (
            "Iniciar"
          ) : isDownloadSource ? (
            "Baixar"
          ) : isInstall ? (
            "Instalar"
          ) : isOpenNav ? (
            "Abrir"
          ) : (
            "Executar"
          )}
        </button>
      )}
    </div>
  );
}
