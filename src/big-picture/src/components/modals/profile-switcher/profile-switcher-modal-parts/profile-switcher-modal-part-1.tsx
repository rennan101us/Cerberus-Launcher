export const MAX_PROFILES = 4;

export interface BigPictureProfileSwitcherModalProps {
  visible: boolean;
  onClose: () => void;
  fallbackAvatarUrl?: string | null;
}
