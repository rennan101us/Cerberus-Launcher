import cn from "classnames";
import type { CSSProperties, ReactNode } from "react";
import type { FocusOverrides } from "../../../../../services";
import type { FocusItemActions } from "../../../../../types";
import { FocusItem } from "../../../../common";
import type { DownloadsHeroSnapshot, DownloadsHeroSnapshotLayer } from "../use-downloads-hero-visual-state";

export interface DownloadsHeroProps {
  snapshot: DownloadsHeroSnapshot | null;
  backgroundLayers: DownloadsHeroSnapshotLayer[];
  getLayerEventHandlers: (layer: DownloadsHeroSnapshotLayer) => {
    onLoad: () => void;
    onError: () => void;
    onTransitionEnd: () => void;
  };
  navigationOrder?: number;
  isInteractive?: boolean;
  onPauseOrResume: () => void;
  onCancel: () => void;
  onOpenDetails: () => void;
  isMoveGrabbed?: boolean;
  isDragSource?: boolean;
  isDragging?: boolean;
  isDropActive?: boolean;
  isDropDisabled?: boolean;
  isMoveModeActive?: boolean;
  nextListFocusId?: string;
}

export interface HeroActionButtonProps {
  focusId: string;
  navigationOverrides: FocusOverrides;
  focusActions?: FocusItemActions;
  variant: "primary" | "secondary" | "danger";
  icon?: ReactNode;
  label: string;
  disabled?: boolean;
  style?: CSSProperties;
  onClick?: () => void;
}

export function HeroActionButton({
  focusId,
  navigationOverrides,
  focusActions,
  variant,
  icon,
  label,
  disabled = false,
  style,
  onClick,
}: Readonly<HeroActionButtonProps>) {
  return (
    <FocusItem
      id={focusId}
      actions={focusActions}
      navigationOverrides={navigationOverrides}
      asChild
    >
      <button
        type="button"
        className={cn(
          "button",
          `button--${variant}`,
          "button--large",
          disabled && "button--disabled"
        )}
        onClick={() => {
          if (disabled) return;
          onClick?.();
        }}
        aria-disabled={disabled}
        style={style}
      >
        {icon ? (
          <div className="button__icon-container--left button__icon-container">
            {icon}
          </div>
        ) : null}
        <p className="button__text">{label}</p>
      </button>
    </FocusItem>
  );
}
