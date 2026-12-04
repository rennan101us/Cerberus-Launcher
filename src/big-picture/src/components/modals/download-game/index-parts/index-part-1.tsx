import { useRef } from "react";
import { type DownloadGameModalProps } from "../download-game-types";
import { DownloadGameModalSession } from "./index-part-2";

export function DownloadGameModal({
  visible,
  onClose,
  game,
}: Readonly<DownloadGameModalProps>) {
  const sessionVersionRef = useRef(0);
  const previousVisibleRef = useRef(visible);
  const previousGameKeyRef = useRef(`${game.shop}:${game.objectId}`);
  const gameSessionKey = `${game.shop}:${game.objectId}`;
  const opened = !previousVisibleRef.current && visible;
  const gameChanged = previousGameKeyRef.current !== gameSessionKey;

  if (visible && (opened || gameChanged)) {
    sessionVersionRef.current += 1;
  }

  previousVisibleRef.current = visible;
  previousGameKeyRef.current = gameSessionKey;

  return (
    <DownloadGameModalSession
      key={`${gameSessionKey}:${sessionVersionRef.current}`}
      visible={visible}
      onClose={onClose}
      game={game}
    />
  );
}
