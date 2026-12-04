import { useNavigationScreenActions } from "../../hooks";

export interface CloudGiftDetails {
  durationMonths: number;
  message: string | null;
  status: string;
  buyer: {
    id: string;
    displayName: string;
    profileImageUrl: string | null;
  };
}

export const ACCEPT_GIFT_FOCUS_ID = "big-picture-cloud-gift-modal-accept";

export const BUYER_PROFILE_FOCUS_ID = "big-picture-cloud-gift-modal-buyer-profile";

export const DECIDE_LATER_FOCUS_ID = "big-picture-cloud-gift-modal-decide-later";

export const MESSAGE_FOCUS_ID = "big-picture-cloud-gift-modal-message";

export const CONTENT_REGION_ID = "big-picture-cloud-gift-modal-content";

export const MESSAGE_SCROLL_STEP = 96;

export const OPEN_ANIMATION_DURATION = 2.912;

export const PANEL_BASE_HEIGHT = 435;

export const MESSAGE_BASE_HEIGHT = 88;

export const MESSAGE_MAX_EXTRA_HEIGHT = 140;

export const LOGO_ANIMATION_DURATION = 6;

export const LOGO_SCALE_TIMES = [0, 0.1684, 1];

export const RING_SCALE_TIMES = [0, 1.0104 / OPEN_ANIMATION_DURATION, 1];

export const RING_MOVE_TIMES = [
  0,
  1.008 / OPEN_ANIMATION_DURATION,
  1.7028 / OPEN_ANIMATION_DURATION,
  1,
];

export const PANEL_REVEAL_TIMES = [0, 1.4346 / OPEN_ANIMATION_DURATION, 1];

export const figmaFirmSpring = (value: number) =>
  1 -
  Math.exp(-value * 11.1803) *
    (Math.cos(value * 0.1581) + 70.7054 * Math.sin(value * 0.1581));

export const figmaSoftSpring = (value: number) =>
  1 -
  Math.exp(-value * 7.6657) *
    (Math.cos(value * 6.7605) + 1.1339 * Math.sin(value * 6.7605));

export const figmaLogoSpring = (value: number) =>
  1 -
  Math.exp(-value * 8.3046) *
    (Math.cos(value * 2.7296) + 3.0424 * Math.sin(value * 2.7296));

export const createRingTransition = (scaleEase: (value: number) => number) => ({
  rotate: {
    duration: OPEN_ANIMATION_DURATION,
    times: RING_SCALE_TIMES,
    ease: [figmaFirmSpring, "linear" as const],
  },
  scaleX: {
    duration: OPEN_ANIMATION_DURATION,
    times: RING_SCALE_TIMES,
    ease: [scaleEase, "linear" as const],
  },
  scaleY: {
    duration: OPEN_ANIMATION_DURATION,
    times: RING_SCALE_TIMES,
    ease: [scaleEase, "linear" as const],
  },
  y: {
    duration: OPEN_ANIMATION_DURATION,
    times: RING_MOVE_TIMES,
    ease: ["linear" as const, figmaFirmSpring, "linear" as const],
  },
});

export interface CloudGiftModalNavigationActionsProps {
  messageFocused: boolean;
  scrollMessageStep: (direction: "up" | "down") => void;
}

export function CloudGiftModalNavigationActions({
  messageFocused,
  scrollMessageStep,
}: CloudGiftModalNavigationActionsProps) {
  useNavigationScreenActions({
    press: {
      b: () => {},
    },
    direction: messageFocused
      ? {
          down: () => scrollMessageStep("down"),
          up: () => scrollMessageStep("up"),
        }
      : {},
  });

  return null;
}
