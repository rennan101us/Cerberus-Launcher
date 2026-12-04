import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@renderer/components";
import type { UserFriend } from "@types";

interface GameRemotePlayTabProps {
  steamAppId: string | null;
  supported: boolean | null;
}

export function GameRemotePlayTab({
  steamAppId,
  supported,
}: Readonly<GameRemotePlayTabProps>) {
  const { t } = useTranslation("game_multiplayer");
  const [isSteamRunning, setSteamRunning] = useState<boolean | null>(null);
  const [friends, setFriends] = useState<UserFriend[]>([]);
  const [inviteUrl, setInviteUrl] = useState("");
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const available = steamAppId !== null && supported !== false;

  useEffect(() => {
    if (!available) return;

    let active = true;
    void window.electron
      .isSteamRunning()
      .then((running) => {
        if (active) setSteamRunning(running);
      })
      .catch(() => {});
    void window.electron
      .getFriendsSnapshot()
      .then((snapshot) => {
        if (!active) return;
        setFriends(
          (snapshot?.friends ?? []).filter(
            (friend) => friend.provider === "steam" && friend.externalId
          )
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [available]);

  const runAction = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await action();
    } catch {
      setError(fallback);
    } finally {
      setBusy(false);
    }
  };

  if (!available) {
    return (
      <div className="game-multiplayer-modal__info-callout">
        {t("remote_play_unavailable")}
      </div>
    );
  }

  return (
    <div className="game-multiplayer-modal__tab-content">
      <div className="game-multiplayer-modal__card">
        {isSteamRunning === false && <p>{t("remote_play_steam_closed")}</p>}
        {supported === null && <p>{t("remote_play_support_unknown")}</p>}
        <p>{t("remote_play_instructions")}</p>
        <div>
          <Button
            disabled={busy}
            onClick={() =>
              void runAction(async () => {
                const opened =
                  await window.electron.openSteamRemotePlayGame(steamAppId);
                if (!opened) {
                  setError("remote_play_launch_failed");
                  return;
                }
                setSteamRunning(null);
                setFeedback("remote_play_open_requested");
              }, "remote_play_launch_failed")
            }
          >
            {t("remote_play_open_game")}
          </Button>
        </div>
        <label htmlFor="remote-play-invite">
          {t("remote_play_invite_link")}
        </label>
        <div className="game-multiplayer-modal__link-box">
          <input
            id="remote-play-invite"
            type="url"
            value={inviteUrl}
            disabled={busy}
            maxLength={512}
            onChange={(event) => {
              setInviteUrl(event.target.value);
              setSent(new Set());
              setError("");
              setFeedback("");
            }}
          />
          <Button
            theme="outline"
            disabled={busy || !inviteUrl.trim()}
            onClick={() => {
              void runAction(async () => {
                const link =
                  await window.electron.validateSteamRemotePlayInvite(
                    inviteUrl
                  );
                if (!link) {
                  setError("remote_play_invalid_invite");
                  return;
                }
                await navigator.clipboard.writeText(link);
                setFeedback("remote_play_copied");
              }, "remote_play_copy_failed");
            }}
          >
            {t("remote_play_copy")}
          </Button>
        </div>
        {feedback && <p role="status">{t(feedback)}</p>}
        {error && <p role="alert">{t(error)}</p>}
      </div>
      {friends.length > 0 && (
        <div className="game-multiplayer-modal__card">
          <span>{t("remote_play_send_to_friend")}</span>
          <div className="game-multiplayer-modal__friends-list">
            {friends.map(({ id, externalId, displayName }) => (
              <div key={id} className="game-multiplayer-modal__friend-item">
                <span>{displayName}</span>
                <Button
                  disabled={busy || !inviteUrl.trim() || sent.has(id)}
                  onClick={() => {
                    if (!externalId) return;
                    void runAction(async () => {
                      const result = await window.electron.sendRemotePlayInvite(
                        {
                          friendSteamId64: externalId,
                          inviteUrl,
                        }
                      );
                      if (!result.success || !result.messageSent) {
                        setError(
                          result.error === "invalid_invite"
                            ? "remote_play_invalid_invite"
                            : "remote_play_send_failed"
                        );
                        return;
                      }
                      setSent((previous) => new Set(previous).add(id));
                    }, "remote_play_send_failed");
                  }}
                >
                  {t(sent.has(id) ? "remote_play_sent" : "remote_play_send")}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
