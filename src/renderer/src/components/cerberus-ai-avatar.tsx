import { useEffect, useState, type ImgHTMLAttributes } from "react";
import cerberusAvatarStaticImg from "@renderer/assets/Cerberus_Pic.svg?url";
import cerberusAvatarAnimatedImg from "@renderer/assets/Cerberus_Neutral_Idle_Motion.svg?url";
import cerberusAvatarTalkImg from "@renderer/assets/Cerberus_Talk_Idle.svg?url";
import cerberusAvatarHappyImg from "@renderer/assets/Cerberus_Happy_Idle.svg?url";
import cerberusAvatarHeadPatImg from "@renderer/assets/Cerberus_Head_Pat.svg?url";

export type CerberusAvatarState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "head_pat";

export interface CerberusAiAvatarProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> {
  size?: number;
  flipped?: boolean;
  animated?: boolean;
  state?: CerberusAvatarState;
  /**
   * When true, dynamically flips the avatar based on which side of the screen
   * the window is positioned:
   * - Window on the right half of the screen -> face left (`scaleX(1)`, default SVG orientation)
   * - Window on the left half of the screen -> face right (`scaleX(-1)`, flipped)
   */
  dynamicScreenSide?: boolean;
}

export function computeShouldFlipForScreenSide(): boolean {
  if (typeof window === "undefined") return false;
  const screenAvailLeft = (window.screen as unknown as { availLeft?: number })?.availLeft ?? 0;
  const screenWidth = window.screen?.availWidth || window.screen?.width || 1920;
  const winLeft = typeof window.screenX === "number" ? window.screenX : window.screenLeft || 0;
  const winWidth = window.outerWidth || window.innerWidth || 560;

  const winCenterX = winLeft - screenAvailLeft + winWidth / 2;
  const screenCenterX = screenWidth / 2;
  // If window center is on the left side of the screen (< screenCenterX), flip so she faces right (scaleX(-1)).
  // If window center is on the right side of the screen (>= screenCenterX), keep her facing left (scaleX(1)).
  return winCenterX < screenCenterX;
}

export function CerberusAiAvatar({
  size = 24,
  flipped = false,
  animated = false,
  state,
  dynamicScreenSide = false,
  className,
  style,
  alt = "Cerberus Assistente",
  ...props
}: CerberusAiAvatarProps) {
  const [internalState, setInternalState] = useState<CerberusAvatarState>(state || "idle");
  const [dynamicFlipped, setDynamicFlipped] = useState<boolean>(() =>
    dynamicScreenSide ? computeShouldFlipForScreenSide() : flipped
  );

  useEffect(() => {
    if (state !== undefined) {
      setInternalState(state);
      return;
    }

    const onStateChanged = (e: Event) => {
      const custom = e as CustomEvent<CerberusAvatarState>;
      if (custom.detail) {
        setInternalState(custom.detail);
      }
    };
    window.addEventListener("cerberus:agent-state-changed", onStateChanged);
    return () => {
      window.removeEventListener("cerberus:agent-state-changed", onStateChanged);
    };
  }, [state]);

  useEffect(() => {
    if (!dynamicScreenSide) return;

    let lastVal = computeShouldFlipForScreenSide();
    setDynamicFlipped(lastVal);

    const checkPosition = () => {
      const nextVal = computeShouldFlipForScreenSide();
      if (nextVal !== lastVal) {
        lastVal = nextVal;
        setDynamicFlipped(nextVal);
      }
    };

    const intervalId = window.setInterval(checkPosition, 120);
    window.addEventListener("resize", checkPosition);
    window.addEventListener("focus", checkPosition);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("resize", checkPosition);
      window.removeEventListener("focus", checkPosition);
    };
  }, [dynamicScreenSide]);

  const effectiveFlipped = dynamicScreenSide ? dynamicFlipped : flipped;
  const effectiveState = state !== undefined ? state : internalState;

  let avatarSrc = animated ? cerberusAvatarAnimatedImg : cerberusAvatarStaticImg;
  if (effectiveState === "head_pat") {
    avatarSrc = cerberusAvatarHeadPatImg;
  } else if (effectiveState === "speaking") {
    avatarSrc = cerberusAvatarTalkImg;
  } else if (effectiveState === "listening") {
    avatarSrc = cerberusAvatarHappyImg;
  } else if (effectiveState === "thinking") {
    avatarSrc = cerberusAvatarAnimatedImg;
  } else if (effectiveState === "idle") {
    avatarSrc = animated ? cerberusAvatarAnimatedImg : cerberusAvatarStaticImg;
  }

  return (
    <img
      src={avatarSrc}
      alt={alt}
      width={size}
      height={size}
      className={className}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "50%",
        objectFit: "cover",
        display: "inline-block",
        verticalAlign: "middle",
        flexShrink: 0,
        transform: effectiveFlipped ? "scaleX(-1)" : undefined,
        transition: "transform 0.18s ease",
        ...style,
      }}
      {...props}
    />
  );
}
