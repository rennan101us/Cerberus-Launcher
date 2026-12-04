import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DashIcon, LinkExternalIcon, MuteIcon, PinIcon, UnmuteIcon, XIcon } from "@primer/octicons-react";
import { Gamepad2, PhoneCall, Play } from "lucide-react";
import cn from "classnames";
import { buildGameDetailsPath } from "@renderer/helpers";
import { buildCerberusInviteUrl } from "@shared";
import SteamLogo from "@renderer/assets/steam-logo.svg?react";
import EpicLogo from "@renderer/assets/epic-integration-logo.svg?react";
import { CerberusAiAvatar } from "@renderer/components/cerberus-ai-avatar";
import type { SocialGameInvite, SocialInvitableGame } from "@types";
import { ChatFriendAvatar, ChatFriendStatus } from "../chat-friend-status";
import { ChatOfficialBadge } from "../chat-official-badge";
import { isOfficialAccount } from "../chat-sidebar-layout";
import { electron, getFriendProvider } from "./chat-conversation-header-part-1";
import type { ChatConversationHeaderProps } from "./chat-conversation-header-part-1";

export function ChatConversationHeader({
  friend,
  isTyping,
  isFloatingLayout = false,
  hideWindowControls = false,
  compactActions = false,
  onOpenGamePath,
  onToggleFloatingLayout,
  onMinimize,
  onCloseWindow,
}: Readonly<ChatConversationHeaderProps>) {
  const { t } = useTranslation("chat_window");

  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [invitableGames, setInvitableGames] = useState<SocialInvitableGame[]>(
    []
  );
  const [loadingGames, setLoadingGames] = useState(false);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setIsInviteOpen(false);
    setFeedback(null);
  }, [friend?.id]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const backgroundImageUrl = friend?.backgroundImageUrl;
  const currentGame = friend?.currentGame;
  const isCerberusAi = friend?.id === "cerberus-ai";
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isPinned, setIsPinned] = useState(() => {
    const saved = localStorage.getItem("cerberus:agent:is-pinned");
    return saved !== null ? saved === "true" : true;
  });

  useEffect(() => {
    if (!isCerberusAi) return;
    (electron as any).getAgentConfig?.().then((cfg: any) => {
      if (cfg && typeof cfg.voiceEnabled === "boolean") {
        setVoiceEnabled(cfg.voiceEnabled);
      }
    }).catch(() => {});

    const onVoiceToggled = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") {
        setVoiceEnabled(custom.detail);
      }
    };
    const onPinToggled = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") {
        setIsPinned(custom.detail);
      }
    };

    window.addEventListener("cerberus:voice-toggled", onVoiceToggled);
    window.addEventListener("cerberus:pin-toggled", onPinToggled);
    return () => {
      window.removeEventListener("cerberus:voice-toggled", onVoiceToggled);
      window.removeEventListener("cerberus:pin-toggled", onPinToggled);
    };
  }, [isCerberusAi]);

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    void (electron as any).updateAgentConfig?.({ voiceEnabled: next });
    window.dispatchEvent(new CustomEvent("cerberus:voice-toggled", { detail: next }));
  };

  const togglePin = () => {
    const next = !isPinned;
    setIsPinned(next);
    localStorage.setItem("cerberus:agent:is-pinned", String(next));
    window.dispatchEvent(new CustomEvent("cerberus:pin-toggled", { detail: next }));
  };

  const isStoreFriend = Boolean(
    friend && (friend.id.startsWith("steam:") || friend.id.startsWith("epic:"))
  );
  const provider = friend ? getFriendProvider(friend) : "steam";

  const handleToggleInvite = async () => {
    if (!friend) return;
    if (isInviteOpen) {
      setIsInviteOpen(false);
      return;
    }

    setIsInviteOpen(true);
    setLoadingGames(true);
    try {
      const games = await electron.socialGetInvitableGames(provider);
      setInvitableGames(games);
    } catch {
      setInvitableGames([]);
    } finally {
      setLoadingGames(false);
    }
  };

  const handleSendInvite = async (game: SocialInvitableGame) => {
    if (!friend) return;
    const key = `${game.shop}:${game.objectId}`;
    setSendingKey(key);
    try {
      await electron.socialSendGameInvite({
        friendId: friend.id,
        gameShop: game.shop,
        objectId: game.objectId,
        gameTitle: game.title,
      });
      setIsInviteOpen(false);
      setFeedback(`Convite enviado: ${game.title}`);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Falha ao enviar convite."
      );
    } finally {
      setSendingKey(null);
    }
  };

  const handleCopyCerberusInvite = (game: SocialInvitableGame) => {
    const link = buildCerberusInviteUrl({
      shop: game.shop,
      objectId: game.objectId,
      title: game.title,
    });
    navigator.clipboard
      .writeText(link)
      .then(() => {
        setFeedback("Link Cerberus copiado!");
        setIsInviteOpen(false);
      })
      .catch(() => {});
  };

  const handleJoinFriend = async () => {
    if (!friend) return;
    const invite: SocialGameInvite = {
      id: `lobby-${friend.id}-${Date.now()}`,
      provider,
      appId: friend.currentGame?.objectId ?? friend.gameLobby?.appId,
      gameTitle: friend.currentGame?.title || "Jogo",
      lobbyId: friend.gameLobby?.lobbyId,
      connectString: friend.gameLobby?.connectString,
      partyId: friend.gameLobby?.partyId,
      inviterId: friend.id,
      createdAt: new Date().toISOString(),
    };
    try {
      const res = await electron.socialAcceptGameInvite(invite);
      if (res.launched) {
        setFeedback(`Abrindo ${invite.gameTitle}...`);
      } else {
        setFeedback(
          `${invite.gameTitle} não está instalado neste dispositivo.`
        );
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Erro ao entrar no jogo."
      );
    }
  };

  return (
    <header
      className={cn("chat-window__conversation-header", {
        "chat-window__conversation-header--banner": backgroundImageUrl,
      })}
    >
      {backgroundImageUrl && (
        <div className="chat-window__header-banner" aria-hidden="true">
          <img src={backgroundImageUrl} alt="" />
        </div>
      )}

      {friend && isCerberusAi && (
        <>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              overflow: "hidden",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <CerberusAiAvatar size={36} animated dynamicScreenSide />
          </div>

          <div className="chat-window__conversation-details">
            <span className="chat-window__conversation-title">
              <span className="chat-window__conversation-name">
                {friend.displayName}
              </span>
            </span>
          </div>
        </>
      )}

      {friend && isOfficialAccount(friend) && !isCerberusAi && (
        <>
          <ChatFriendAvatar friend={friend} size={32} />

          <div className="chat-window__conversation-details">
            <span className="chat-window__conversation-title">
              <span className="chat-window__conversation-name">
                {friend.displayName}
              </span>
              <ChatOfficialBadge size={16} />
            </span>
            <span className="chat-window__friend-status">
              {t("official_subtitle")}
            </span>
          </div>
        </>
      )}

      {friend && !isOfficialAccount(friend) && !isCerberusAi && (
        <>
          <ChatFriendAvatar friend={friend} size={32} />

          <div className="chat-window__conversation-details">
            <span className="chat-window__conversation-title">
              <span className="chat-window__conversation-name">
                {friend.displayName}
              </span>
              {isStoreFriend && (
                <span
                  className={cn(
                    "chat-window__provider-badge",
                    `chat-window__provider-badge--${provider}`
                  )}
                  title={provider === "steam" ? "Steam" : "Epic Games"}
                >
                  {provider === "steam" ? (
                    <SteamLogo width={11} height={11} />
                  ) : (
                    <EpicLogo width={11} height={11} />
                  )}
                </span>
              )}
            </span>

            {feedback ? (
              <span className="chat-window__header-feedback">{feedback}</span>
            ) : currentGame && !isTyping ? (
              <button
                type="button"
                className="chat-window__game-link"
                onClick={() => {
                  const gamePath = buildGameDetailsPath(currentGame);
                  if (onOpenGamePath) {
                    onOpenGamePath(gamePath);
                    return;
                  }
                  void electron.openGameInMainWindow(gamePath);
                }}
                title={t("open_game", { game: currentGame.title })}
              >
                <ChatFriendStatus friend={friend} />
                <LinkExternalIcon
                  size={12}
                  className="chat-window__game-link-icon"
                />
              </button>
            ) : (
              <ChatFriendStatus friend={friend} isTyping={isTyping} />
            )}
          </div>

          {isStoreFriend && (
            <div className="chat-window__header-actions">
              {provider === "steam" && (
                <button
                  type="button"
                  className="chat-window__header-voice-button"
                  onClick={() => {
                    void electron.socialStartVoiceCall(friend.id);
                  }}
                  title={`Entrar em chamada de voz com ${friend.displayName} (Steam)`}
                  aria-label={`Entrar em chamada de voz com ${friend.displayName} (Steam)`}
                >
                  <PhoneCall size={14} />
                  {!compactActions && <span>Voz</span>}
                </button>
              )}

              {friend.gameLobby?.joinable && (
                <button
                  type="button"
                  className="chat-window__header-join-button"
                  onClick={() => void handleJoinFriend()}
                  title={`Entrar no jogo de ${friend.displayName}`}
                  aria-label={`Entrar no jogo de ${friend.displayName}`}
                >
                  <Play size={12} />
                  {!compactActions && <span>Entrar</span>}
                </button>
              )}

              <div className="chat-window__header-invite-wrap">
                <button
                  type="button"
                  className={cn("chat-window__header-invite-button", {
                    "chat-window__header-invite-button--active": isInviteOpen,
                  })}
                  onClick={() => void handleToggleInvite()}
                  title="Chamar para jogar"
                  aria-label="Chamar para jogar"
                  aria-expanded={isInviteOpen}
                >
                  <Gamepad2 size={14} />
                  {!compactActions && <span>Chamar para jogar</span>}
                </button>

                {isInviteOpen && (
                  <div className="chat-window__header-invite-popover">
                    <div className="chat-window__header-invite-popover-title">
                      <span>
                        Escolha um jogo (
                        {provider === "steam" ? "Steam" : "Epic"})
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsInviteOpen(false)}
                        aria-label="Fechar"
                      >
                        <XIcon size={12} />
                      </button>
                    </div>
                    {loadingGames ? (
                      <p className="chat-window__header-invite-empty">
                        Carregando jogos...
                      </p>
                    ) : invitableGames.length === 0 ? (
                      <p className="chat-window__header-invite-empty">
                        Nenhum jogo encontrado. Sincronize sua conta em
                        Configurações → Integrações.
                      </p>
                    ) : (
                      <div className="chat-window__header-invite-list">
                        {invitableGames.slice(0, 15).map((game) => {
                          const key = `${game.shop}:${game.objectId}`;
                          const busy = sendingKey === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={busy}
                              className="chat-window__header-invite-item"
                              onClick={() => void handleSendInvite(game)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                handleCopyCerberusInvite(game);
                              }}
                              title="Clique com botão esquerdo para enviar no chat. Botão direito para copiar link Cerberus."
                            >
                              <span>{game.title}</span>
                              <small>
                                {busy
                                  ? "Enviando..."
                                  : game.isInstalled
                                    ? "Instalado"
                                    : "Biblioteca"}
                              </small>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <div style={{ marginLeft: "auto", marginRight: 8, display: "flex", alignItems: "center", gap: 6, WebkitAppRegion: "no-drag" } as React.CSSProperties}>
        {onToggleFloatingLayout && (
          <button
            type="button"
            onClick={onToggleFloatingLayout}
            title={
              isFloatingLayout
                ? "Voltar ao layout padrão do chat"
                : "Alternar para chat flutuante transparente (sempre no topo, inclusive em jogos em tela cheia)"
            }
            aria-label={isFloatingLayout ? "Layout padrão" : "Chat flutuante transparente"}
            style={{
              background: isFloatingLayout
                ? "rgba(var(--color-accent-rgb, 22, 177, 149), 0.2)"
                : "rgba(255, 255, 255, 0.06)",
              border: isFloatingLayout
                ? "1px solid var(--color-accent, #16b195)"
                : "1px solid rgba(255, 255, 255, 0.12)",
              color: isFloatingLayout ? "var(--color-accent, #30edc5)" : "#a1a1aa",
              borderRadius: "50%",
              width: 30,
              height: 30,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.2s ease",
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="3" width="20" height="18" rx="3" />
              <rect x="11" y="10" width="9" height="8" rx="1.5" />
            </svg>
          </button>
        )}

        {isCerberusAi && (
          <>
            <button
              type="button"
              onClick={togglePin}
              title={
                isPinned
                  ? "Conversa fixada: o histórico será mantido ao fechar a janela (clique para desafixar)"
                  : "Fixar conversa para manter o histórico ao fechar a janela"
              }
              aria-label={isPinned ? "Desafixar conversa da Cerberus" : "Fixar conversa da Cerberus"}
              style={{
                background: isPinned
                  ? "rgba(var(--color-accent-rgb, 22, 177, 149), 0.2)"
                  : "rgba(255, 255, 255, 0.06)",
                border: isPinned
                  ? "1px solid var(--color-accent, #16b195)"
                  : "1px solid rgba(255, 255, 255, 0.12)",
                color: isPinned ? "var(--color-accent, #30edc5)" : "#a1a1aa",
                borderRadius: "50%",
                width: 30,
                height: 30,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.2s ease",
              }}
            >
              <PinIcon size={14} />
            </button>

            <button
              type="button"
              onClick={toggleVoice}
              title={
                voiceEnabled
                  ? "Respostas automáticas por voz ativadas (clique para silenciar)"
                  : "Respostas automáticas por voz desativadas (clique para ativar)"
              }
              aria-label={voiceEnabled ? "Silenciar voz da Cerberus" : "Ativar voz da Cerberus"}
              style={{
                background: voiceEnabled
                  ? "rgba(var(--color-accent-rgb, 22, 177, 149), 0.2)"
                  : "rgba(255, 255, 255, 0.06)",
                border: voiceEnabled
                  ? "1px solid var(--color-accent, #16b195)"
                  : "1px solid rgba(255, 255, 255, 0.12)",
                color: voiceEnabled ? "var(--color-accent, #30edc5)" : "#a1a1aa",
                borderRadius: "50%",
                width: 30,
                height: 30,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.2s ease",
              }}
            >
              {voiceEnabled ? <UnmuteIcon size={14} /> : <MuteIcon size={14} />}
            </button>
          </>
        )}
      </div>

      {!electron.hasNativeWindowDecorations && !hideWindowControls && (
        <div className="chat-window__window-controls">
          <button
            type="button"
            className="chat-window__window-control"
            onClick={onMinimize}
            title={t("minimize")}
            aria-label={t("minimize")}
          >
            <DashIcon size={16} />
          </button>
          <button
            type="button"
            className="chat-window__window-control chat-window__window-control--close"
            onClick={onCloseWindow}
            title={t("close_window")}
            aria-label={t("close_window")}
          >
            <XIcon size={16} />
          </button>
        </div>
      )}
    </header>
  );
}
