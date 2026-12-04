import cn from "classnames";
import { useTranslation } from "react-i18next";
import { CornersIn, CornersOut, Pause, Play } from "@phosphor-icons/react";
import { VolumeIcon, preventFocusOnClick } from "./gallery-video-player-part-1";
import { usePointerRatio } from "./gallery-video-player-part-5";
import type { SeekDirection, SeekIndicatorState, VolumeIndicatorState, QualityOption } from "./gallery-video-player-part-1";

export function SeekIndicatorBadge({
  direction,
  indicator,
  onHidden,
}: Readonly<{
  direction: SeekDirection;
  indicator: SeekIndicatorState;
  onHidden: (direction: SeekDirection) => void;
}>) {
  return (
    <div
      className={cn(
        "gallery-video__seek-indicator",
        `gallery-video__seek-indicator--${direction}`,
        {
          "gallery-video__seek-indicator--hiding": indicator.hiding,
          "gallery-video__seek-indicator--canceled": indicator.canceled,
        }
      )}
      aria-hidden
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && indicator.hiding) {
          onHidden(direction);
        }
      }}
    >
      <div
        key={`arrows-${indicator.presses}`}
        className="gallery-video__seek-arrows"
      >
        {[0, 1, 2].map((arrow) => (
          <Play key={arrow} size={11} weight="fill" />
        ))}
      </div>
      <span
        key={`amount-${indicator.amount}`}
        className="gallery-video__seek-amount"
      >
        {direction === "back" ? "-" : "+"}
        {indicator.amount}s
      </span>
    </div>
  );
}

export function VolumeIndicatorBadge({
  indicator,
  level,
  onHidden,
}: Readonly<{
  indicator: VolumeIndicatorState;
  level: number;
  onHidden: () => void;
}>) {
  const percent = Math.round(level * 100);

  return (
    <div
      className={cn("gallery-video__volume-indicator", {
        "gallery-video__volume-indicator--hiding": indicator.hiding,
      })}
      aria-hidden
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && indicator.hiding) {
          onHidden();
        }
      }}
    >
      <span
        key={`icon-${indicator.presses}`}
        className="gallery-video__volume-indicator-icon"
      >
        <VolumeIcon level={level} size={18} />
      </span>
      <span className="gallery-video__volume-indicator-track">
        <span
          className="gallery-video__volume-indicator-fill"
          style={{ transform: `scaleX(${level})` }}
        />
      </span>
      <span
        key={`value-${percent}`}
        className="gallery-video__volume-indicator-value"
      >
        {percent}%
      </span>
    </div>
  );
}

export function PlaybackIcon({
  playing,
  size,
}: Readonly<{ playing: boolean; size: number }>) {
  return playing ? (
    <Pause size={size} weight="fill" />
  ) : (
    <Play size={size} weight="fill" />
  );
}

export function FullscreenButton({
  isFullscreen,
  isInline,
  tooltipId,
  onClick,
}: Readonly<{
  isFullscreen: boolean;
  isInline: boolean;
  tooltipId: string;
  onClick: () => void;
}>) {
  const { t } = useTranslation("game_details");
  const label = isFullscreen ? t("exit_fullscreen") : t("fullscreen");

  return (
    <button
      type="button"
      className="gallery-video__button gallery-video__button--fullscreen"
      onClick={onClick}
      onMouseDown={preventFocusOnClick}
      aria-label={label}
      data-tooltip-id={tooltipId}
      data-tooltip-content={`${label} (F)`}
      data-tooltip-place="top"
    >
      {isFullscreen ? (
        <CornersIn size={34} weight="bold" />
      ) : (
        <CornersOut size={isInline ? 24 : 26} weight="bold" />
      )}
    </button>
  );
}

export function VolumeControl({
  level,
  iconSize,
  tooltipId,
  slider,
  onToggleMute,
}: Readonly<{
  level: number;
  iconSize: number;
  tooltipId: string;
  slider: ReturnType<typeof usePointerRatio>;
  onToggleMute: () => void;
}>) {
  const { t } = useTranslation("game_details");
  const muteLabel = level === 0 ? t("unmute") : t("mute");

  return (
    <div
      className={cn("gallery-video__volume", {
        "gallery-video__volume--active": slider.dragging,
      })}
    >
      <button
        type="button"
        className="gallery-video__button"
        onClick={onToggleMute}
        onMouseDown={preventFocusOnClick}
        aria-label={muteLabel}
        data-tooltip-id={tooltipId}
        data-tooltip-content={`${muteLabel} (M)`}
        data-tooltip-place="top"
      >
        <VolumeIcon level={level} size={iconSize} />
      </button>

      <div
        ref={slider.ref}
        className="gallery-video__volume-slider"
        style={{ "--volume": level } as React.CSSProperties}
        role="slider"
        tabIndex={-1}
        aria-label={t("volume")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(level * 100)}
        {...slider.handlers}
      >
        <div className="gallery-video__volume-track">
          <div className="gallery-video__volume-fill" />
        </div>
        <div className="gallery-video__volume-thumb" />
      </div>
    </div>
  );
}

export interface QualityControlProps {
  menuRef: React.RefObject<HTMLDivElement>;
  options: QualityOption[];
  selected: number;
  open: boolean;
  focusedIndex: number | null;
  iconSize: number;
  tooltipId: string;
  onToggle: () => void;
  onSelect: (id: number) => void;
}
