import cerberusBrandMarkUrl from "@renderer/assets/cerberus-brand-mark.svg?url";
import { useEffect, useState, type CSSProperties } from "react";
import confetti from "canvas-confetti";
import { DownloadSimpleIcon, GearIcon, XIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import cn from "classnames";
import { Button } from "../../button";
import { type BigPictureToastAction, type BigPictureToastFallbackVisual } from "../../../../stores";

export interface BigPictureToastCardProps {
  title: string;
  message?: string;
  imageUrl?: string;
  color?: string;
  fallbackVisual?: BigPictureToastFallbackVisual;
  action?: BigPictureToastAction;
  progress?: number;
  onClose?: () => void;
  closeOnAction?: boolean;
  announce?: boolean;
}

export interface BigPictureToastProps extends BigPictureToastCardProps {
  visible: boolean;
  duration: number;
  version: number;
  onClose: (version?: number) => void;
}

export const INITIAL_PROGRESS = 100;

export const DEFAULT_FALLBACK_VISUAL: BigPictureToastFallbackVisual = "hydra";

export function fireToastConfetti(
  fire: ReturnType<typeof confetti.create> | null | undefined,
  toastElement: HTMLElement | null | undefined
) {
  if (!fire || !toastElement) return;

  const rect = toastElement.getBoundingClientRect();
  const viewportWidth = globalThis.window.innerWidth;
  const viewportHeight = globalThis.window.innerHeight;
  const centerX = (rect.left + rect.width / 2) / viewportWidth;
  const launchY = (rect.top + rect.height * 0.2) / viewportHeight;

  const baseOptions = {
    ticks: 220,
    gravity: 1.15,
    drift: 0,
    scalar: 1.02,
    zIndex: 60,
  } as const;

  void fire({
    ...baseOptions,
    particleCount: 34,
    spread: 68,
    startVelocity: 40,
    angle: 90,
    origin: { x: centerX, y: launchY },
  });

  globalThis.window.setTimeout(() => {
    void fire({
      ...baseOptions,
      particleCount: 24,
      spread: 84,
      startVelocity: 32,
      angle: 90,
      origin: {
        x: centerX,
        y: launchY + (rect.height * 0.02) / viewportHeight,
      },
    });
  }, 90);
}

export function getToastStyle(color?: string): CSSProperties | undefined {
  if (!color) return undefined;

  return {
    backgroundImage: `radial-gradient(circle at left top, color-mix(in srgb, ${color} 10%, transparent) 0%, color-mix(in srgb, ${color} 6.5%, transparent) 36%, color-mix(in srgb, ${color} 3%, transparent) 56%, transparent 75%)`,
  } satisfies CSSProperties;
}

export function BigPictureToastCard({
  title,
  message,
  imageUrl,
  color,
  fallbackVisual = DEFAULT_FALLBACK_VISUAL,
  action,
  progress = INITIAL_PROGRESS,
  onClose,
  closeOnAction = true,
  announce = true,
}: Readonly<BigPictureToastCardProps>) {
  const { t } = useTranslation();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [imageUrl]);

  const resolvedImageUrl = imageFailed ? undefined : imageUrl;
  const hasAccent = Boolean(color);
  const toastStyle = getToastStyle(color);

  const fallbackIcon =
    fallbackVisual === "settings" ? (
      <GearIcon
        size={32}
        weight="regular"
        className="big-picture-toast__fallback-symbol"
      />
    ) : fallbackVisual === "downloads" ? (
      <DownloadSimpleIcon
        size={32}
        weight="regular"
        className="big-picture-toast__fallback-symbol"
      />
    ) : (
      <img
        src={cerberusBrandMarkUrl}
        alt=""
        className="big-picture-toast__fallback-image"
      />
    );

  return (
    <div
      className={cn("big-picture-toast", {
        "big-picture-toast--accented": hasAccent,
        "big-picture-toast--with-action": Boolean(action),
      })}
      style={toastStyle}
      role={announce ? "status" : undefined}
      aria-live={announce ? "polite" : undefined}
    >
      <div className="big-picture-toast__content">
        <div className="big-picture-toast__media" aria-hidden="true">
          {resolvedImageUrl ? (
            <img
              src={resolvedImageUrl}
              alt=""
              className="big-picture-toast__media-image"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="big-picture-toast__fallback-icon">
              {fallbackIcon}
            </div>
          )}
        </div>

        <div className="big-picture-toast__divider" aria-hidden="true" />

        <div className="big-picture-toast__text">
          <span className="big-picture-toast__title">{title}</span>
          {message ? (
            <p className="big-picture-toast__description">{message}</p>
          ) : null}
        </div>

        {action ? (
          <Button
            variant="secondary"
            size="medium"
            className="big-picture-toast__action"
            focusable={false}
            tabIndex={-1}
            onClick={() => {
              void Promise.resolve(action.onClick());
              if (closeOnAction) onClose?.();
            }}
          >
            {action.label}
          </Button>
        ) : null}

        <button
          type="button"
          className="big-picture-toast__close"
          onClick={onClose}
          aria-label={t("close", { ns: "catalogue", defaultValue: "Close" })}
          tabIndex={-1}
        >
          <XIcon size={18} />
        </button>
      </div>

      <div className="big-picture-toast__progress" aria-hidden="true">
        <div
          className="big-picture-toast__progress-fill"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      </div>
    </div>
  );
}
