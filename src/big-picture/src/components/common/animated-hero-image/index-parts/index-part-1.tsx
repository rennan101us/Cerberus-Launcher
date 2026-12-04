import { type HTMLMotionProps } from "framer-motion";

export interface AnimatedHeroImageProps
  extends Omit<HTMLMotionProps<"img">, "src"> {
  imageUrl: string;
}

export const FALLBACK_BACKGROUND_COLOR = "rgba(8, 8, 8, 1)";

export const RGBA_WITH_ALPHA =
  /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*[\d.]+\s*\)$/;

export function getBackgroundColor(element: HTMLElement) {
  const elementStyles = globalThis.getComputedStyle(element);
  const rootStyles = globalThis.getComputedStyle(
    globalThis.document.documentElement
  );

  return (
    elementStyles.getPropertyValue("--background").trim() ||
    rootStyles.getPropertyValue("--background").trim() ||
    elementStyles.backgroundColor ||
    FALLBACK_BACKGROUND_COLOR
  );
}

export function withAlpha(color: string, alpha: number) {
  const normalizedAlpha = Math.max(0, Math.min(1, alpha));

  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${normalizedAlpha})`);
  }

  const rgbaMatch = RGBA_WITH_ALPHA.exec(color);

  if (rgbaMatch) {
    return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${normalizedAlpha})`;
  }

  return FALLBACK_BACKGROUND_COLOR;
}

export function getCoverCrop(
  imageWidth: number,
  imageHeight: number,
  containerWidth: number,
  containerHeight: number
) {
  const imageAspectRatio = imageWidth / imageHeight;
  const containerAspectRatio = containerWidth / containerHeight;

  if (imageAspectRatio > containerAspectRatio) {
    const cropWidth = imageHeight * containerAspectRatio;

    return {
      sourceX: (imageWidth - cropWidth) / 2,
      sourceY: 0,
      sourceWidth: cropWidth,
      sourceHeight: imageHeight,
    };
  }

  const cropHeight = imageWidth / containerAspectRatio;

  return {
    sourceX: 0,
    sourceY: (imageHeight - cropHeight) / 2,
    sourceWidth: imageWidth,
    sourceHeight: cropHeight,
  };
}

export function createLayer(width: number, height: number, devicePixelRatio: number) {
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = Math.round(width * devicePixelRatio);
  canvas.height = Math.round(height * devicePixelRatio);

  const context = canvas.getContext("2d");

  if (!context) return null;

  context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

  return { canvas, context };
}
