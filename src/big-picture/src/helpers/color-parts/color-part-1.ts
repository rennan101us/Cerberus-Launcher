export const DEFAULT_SAMPLE_SIZE = 48;

export const DEFAULT_ALPHA_THRESHOLD = 128;

export const DEFAULT_QUANTIZATION_STEP = 24;

export interface RGBColor {
  r: number;
  g: number;
  b: number;
}

export interface DominantColorOptions {
  sampleSize?: number;
  alphaThreshold?: number;
  quantizationStep?: number;
}

export interface ColorBucket {
  count: number;
  r: number;
  g: number;
  b: number;
}

export interface HSLColor {
  h: number;
  s: number;
  l: number;
}

export interface ColorMetrics {
  saturation: number;
  lightness: number;
  chroma: number;
  value: number;
}

export const LIGHT_TEXT_COLOR = "var(--primary)";

export const DARK_TEXT_COLOR = "var(--background)";

export const clampChannel = (value: number) => {
  return Math.max(0, Math.min(255, Math.round(value)));
};

export const toHex = (value: number) => {
  return clampChannel(value).toString(16).padStart(2, "0");
};

export const rgbToHex = ({ r, g, b }: RGBColor) => {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

export const rgbToHsl = ({ r, g, b }: RGBColor): HSLColor => {
  const normalizedRed = r / 255;
  const normalizedGreen = g / 255;
  const normalizedBlue = b / 255;
  const maxChannel = Math.max(normalizedRed, normalizedGreen, normalizedBlue);
  const minChannel = Math.min(normalizedRed, normalizedGreen, normalizedBlue);
  const delta = maxChannel - minChannel;
  const lightness = (maxChannel + minChannel) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l: lightness };
  }

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));

  let hue = 0;

  switch (maxChannel) {
    case normalizedRed:
      hue = ((normalizedGreen - normalizedBlue) / delta) % 6;
      break;
    case normalizedGreen:
      hue = (normalizedBlue - normalizedRed) / delta + 2;
      break;
    default:
      hue = (normalizedRed - normalizedGreen) / delta + 4;
      break;
  }

  return {
    h: (hue * 60 + 360) % 360,
    s: saturation,
    l: lightness,
  };
};

export const hslToRgb = ({ h, s, l }: HSLColor): RGBColor => {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const hueSegment = h / 60;
  const x = chroma * (1 - Math.abs((hueSegment % 2) - 1));

  let red = 0;
  let green = 0;
  let blue = 0;

  if (hueSegment >= 0 && hueSegment < 1) {
    red = chroma;
    green = x;
  } else if (hueSegment < 2) {
    red = x;
    green = chroma;
  } else if (hueSegment < 3) {
    green = chroma;
    blue = x;
  } else if (hueSegment < 4) {
    green = x;
    blue = chroma;
  } else if (hueSegment < 5) {
    red = x;
    blue = chroma;
  } else {
    red = chroma;
    blue = x;
  }

  const match = l - chroma / 2;

  return {
    r: (red + match) * 255,
    g: (green + match) * 255,
    b: (blue + match) * 255,
  };
};

export const getColorMetrics = (color: RGBColor): ColorMetrics => {
  const hsl = rgbToHsl(color);
  const maxChannel = Math.max(color.r, color.g, color.b) / 255;
  const minChannel = Math.min(color.r, color.g, color.b) / 255;

  return {
    saturation: hsl.s,
    lightness: hsl.l,
    chroma: (maxChannel - minChannel) * 255,
    value: maxChannel,
  };
};

export const boostAccentColor = (color: RGBColor): RGBColor => {
  const hsl = rgbToHsl(color);

  return hslToRgb({
    h: hsl.h,
    s: Math.min(1, Math.max(hsl.s, 0.68)),
    l: Math.max(0.42, Math.min(0.62, hsl.l)),
  });
};

export const quantizeChannel = (value: number, step: number) => {
  return Math.min(255, Math.round(value / step) * step);
};

export const normalizeHexColor = (value: string) => {
  const normalizedValue = value.trim().replace(/^#/, "");

  if (/^[\da-f]{3}$/i.test(normalizedValue)) {
    return normalizedValue
      .split("")
      .map((char) => `${char}${char}`)
      .join("");
  }

  if (/^[\da-f]{6}$/i.test(normalizedValue)) {
    return normalizedValue;
  }

  return null;
};

export const parseHexColor = (value: string): RGBColor | null => {
  const normalizedValue = normalizeHexColor(value);

  if (!normalizedValue) return null;

  return {
    r: Number.parseInt(normalizedValue.slice(0, 2), 16),
    g: Number.parseInt(normalizedValue.slice(2, 4), 16),
    b: Number.parseInt(normalizedValue.slice(4, 6), 16),
  };
};

export const toRelativeLuminance = (channel: number) => {
  const normalizedChannel = channel / 255;

  if (normalizedChannel <= 0.03928) {
    return normalizedChannel / 12.92;
  }

  return ((normalizedChannel + 0.055) / 1.055) ** 2.4;
};

export const getContrastRatio = (foreground: RGBColor, background: RGBColor) => {
  const foregroundLuminance =
    0.2126 * toRelativeLuminance(foreground.r) +
    0.7152 * toRelativeLuminance(foreground.g) +
    0.0722 * toRelativeLuminance(foreground.b);
  const backgroundLuminance =
    0.2126 * toRelativeLuminance(background.r) +
    0.7152 * toRelativeLuminance(background.g) +
    0.0722 * toRelativeLuminance(background.b);
  const lighterLuminance = Math.max(foregroundLuminance, backgroundLuminance);
  const darkerLuminance = Math.min(foregroundLuminance, backgroundLuminance);

  return (lighterLuminance + 0.05) / (darkerLuminance + 0.05);
};

export function getContrastTextColor(
  backgroundColor: string | null | undefined
) {
  if (!backgroundColor) return DARK_TEXT_COLOR;

  const background = parseHexColor(backgroundColor);

  if (!background) return DARK_TEXT_COLOR;

  const lightTextContrast = getContrastRatio(
    { r: 255, g: 255, b: 255 },
    background
  );
  const darkTextContrast = getContrastRatio({ r: 8, g: 8, b: 8 }, background);

  return lightTextContrast >= darkTextContrast
    ? LIGHT_TEXT_COLOR
    : DARK_TEXT_COLOR;
}

export const loadImage = (src: string) => {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();

    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    image.src = src;
  });
};
