import { type ReactNode } from "react";
import { type Transition } from "framer-motion";
import { useNavigationScreenActions } from "../../../../hooks";
import type { ScreenActions } from "../../../../types";

export interface ModalProps {
  visible: boolean;
  onClose: () => void;
  onBack?: () => void;
  title: string;
  headerContent?: ReactNode;
  description?: string;
  children: ReactNode;
  className?: string;
  backdropClassName?: string;
  coverImage?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  closeOnB?: boolean;
  busy?: boolean;
  ariaLabel?: string;
  animateLayout?: boolean;
  initialFocusId?: string;
  rootRegionId?: string;
  layoutTransition?: Transition;
  onExitComplete?: () => void;
}

export const MODAL_OWNED_OVERLAY_ATTRIBUTE = "data-hydra-modal-owned-overlay";

export interface ModalBackActionProps {
  enabled: boolean;
  isExiting: boolean;
  isBusy: boolean;
  onBack: () => void;
}

export const swallowBPress = () => {};

export function getModalBackActions({
  enabled,
  isExiting,
  isBusy,
  onBack,
}: Readonly<ModalBackActionProps>): ScreenActions {
  if (isExiting || isBusy) return { press: { b: swallowBPress } };
  if (enabled) return { press: { b: onBack } };
  return {};
}

export function ModalBackAction(props: Readonly<ModalBackActionProps>) {
  useNavigationScreenActions(getModalBackActions(props));

  return null;
}
