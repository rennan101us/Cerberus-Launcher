export interface ImageCropModalLabels {
  apply: string;
  applying: string;
  cancel: string;
  reset: string;
  rotate: string;
  toggleGrid: string;
  zoom: string;
  zoomIn: string;
  zoomOut: string;
}

export interface ImageCropModalProps {
  visible: boolean;
  imagePath: string | null;
  outputWidth: number;
  outputHeight: number;
  preserveSourceAspectRatio?: boolean;
  maxFrameWidth?: number;
  title: React.ReactNode;
  description?: string;
  stageLabel: string;
  errorMessage: string;
  labels: ImageCropModalLabels;
  onClose: () => void;
  onApply: (croppedImagePath: string) => Promise<void> | void;
}

export const MAX_ZOOM = 4;

export const MIN_ZOOM = 1;

export const ZOOM_STEP = 0.25;

export const KEYBOARD_PAN_STEP = 10;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export const getFrameWidth = (
  outputWidth: number,
  outputHeight: number,
  maxFrameWidth?: number
): string => {
  const aspectRatio = outputWidth / outputHeight;

  if (maxFrameWidth !== undefined) {
    const viewportLimit = aspectRatio > 2 ? 80 : 72;
    return `min(${maxFrameWidth}px, ${viewportLimit}vw)`;
  }

  if (aspectRatio < 1) {
    return `min(420px, 72vw, calc(65vh * ${aspectRatio}))`;
  }

  if (aspectRatio > 2) {
    return "min(720px, 80vw)";
  }

  return `min(560px, 76vw, calc(65vh * ${aspectRatio}))`;
};
