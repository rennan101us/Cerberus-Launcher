import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavigationLayer } from "../../components/common/navigation-layer";
import { VerticalFocusGroup } from "../../components/common/vertical-focus-group";
import { FocusRegionContext } from "../../components/context";
import { PlayIcon, XIcon } from "@phosphor-icons/react";
import type { MusicTrack } from "../../../../types/ipc/music.ipc.types";
import { useNavigation } from "../../hooks/use-navigation.hook";
import { useNavigationScreenActions } from "../../hooks/use-navigation-screen-actions.hook";
import { MusicButton } from "./music-button";
import "./music-queue-popover.scss";

interface MusicQueuePopoverProps {
  open: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  currentTrack: MusicTrack | null;
  queue: MusicTrack[];
  onClose: () => void;
  onSelectTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
}

function fmtDur(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function MusicQueuePopover({
  open,
  anchorRef,
  currentTrack,
  queue,
  onClose,
  onSelectTrack,
}: MusicQueuePopoverProps) {
  const popoverRef = useRef<HTMLElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; bottom: number } | null>(null);
  const { setFocus } = useNavigation();

  const list = queue.length > 0 ? queue : currentTrack ? [currentTrack] : [];
  const currentIdx = currentTrack
    ? list.findIndex(
        (track) =>
          track.id === currentTrack.id ||
          (track.catalogueId && track.catalogueId === currentTrack.catalogueId)
      )
    : -1;
  const initialFocusId =
    list.length > 0
      ? `music-queue-popover-item-${currentIdx >= 0 ? currentIdx : 0}`
      : "music-queue-popover-close";

  const handleClose = useCallback(() => {
    onClose();
    requestAnimationFrame(() => {
      setFocus("music-bottom-bar-queue-btn");
      anchorRef?.current?.querySelector<HTMLButtonElement>("button")?.focus();
    });
  }, [onClose, setFocus, anchorRef]);

  useNavigationScreenActions(open ? { press: { b: handleClose } } : {});

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const anchor = anchorRef?.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(390, window.innerWidth - 32);
      const left = Math.max(
        16,
        Math.min(rect.right - width, window.innerWidth - width - 16)
      );
      const bottom = Math.max(16, window.innerHeight - rect.top + 12);
      setCoords({ left, bottom });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      setFocus(initialFocusId);
      const targetEl = popoverRef.current?.querySelector<HTMLButtonElement>(
        `[data-focus-id="${initialFocusId}"]`
      );
      (targetEl ?? popoverRef.current?.querySelector<HTMLButtonElement>("button"))?.focus();
    });

    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      handleClose();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
      }
    };

    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, initialFocusId, setFocus, anchorRef, handleClose]);

  if (!open) return null;

  const portalRoot = document.getElementById("big-picture") ?? document.body;

  const content = (
    <NavigationLayer
      layerId="music-queue-popover"
      initialFocusId={initialFocusId}
      restoreFocusOnUnmount
    >
      <FocusRegionContext.Provider value={null}>
        <VerticalFocusGroup asChild autoScrollMode="item">
          <aside
        ref={popoverRef}
        className="bp-music-queue-popover"
        role="dialog"
        aria-label="Fila de reprodução"
        style={
          coords
            ? { position: "fixed", left: `${coords.left}px`, bottom: `${coords.bottom}px`, right: "auto" }
            : undefined
        }
      >
        <div className="bp-music-queue-popover__head">
          <strong>Fila de reprodução ({list.length})</strong>
          <MusicButton
            focusId="music-queue-popover-close"
            type="button"
            className="bp-music-queue-popover__close"
            onClick={handleClose}
            title="Fechar fila"
          >
            <XIcon size={15} />
          </MusicButton>
        </div>

        {list.length === 0 ? (
          <p className="bp-music-queue-popover__empty">
            Nenhuma música na fila no momento.
          </p>
        ) : (
          <div className="bp-music-queue-popover__list">
            {list.map((track, idx) => {
              const isCurrent =
                currentTrack &&
                (track.id === currentTrack.id ||
                  (track.catalogueId &&
                    track.catalogueId === currentTrack.catalogueId));
              return (
                <MusicButton
                  key={`${track.id}-${idx}`}
                  focusId={`music-queue-popover-item-${idx}`}
                  type="button"
                  className={`bp-music-queue-popover__item ${isCurrent ? "is-current" : ""}`}
                  onClick={() => onSelectTrack(track, list)}
                >
                  <span className="bp-music-queue-popover__idx">
                    {isCurrent ? <PlayIcon size={13} weight="fill" /> : idx + 1}
                  </span>
                  {track.artworkUrl && <img src={track.artworkUrl} alt="" />}
                  <div className="bp-music-queue-popover__meta">
                    <strong>{track.title}</strong>
                    <span>{track.artist}</span>
                  </div>
                  {track.durationSec > 0 && (
                    <span className="bp-music-queue-popover__dur">
                      {fmtDur(track.durationSec)}
                    </span>
                  )}
                </MusicButton>
              );
            })}
          </div>
        )}
          </aside>
        </VerticalFocusGroup>
      </FocusRegionContext.Provider>
    </NavigationLayer>
  );

  return createPortal(content, portalRoot);
}
