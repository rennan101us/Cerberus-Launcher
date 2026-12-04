import { DEFAULT_SAMPLE_SIZE, DEFAULT_ALPHA_THRESHOLD, DEFAULT_QUANTIZATION_STEP, loadImage, quantizeChannel, getColorMetrics, rgbToHex, boostAccentColor } from "./color-part-1";
import type { DominantColorOptions, ColorBucket } from "./color-part-1";

export async function getDominantColorFromImage(
  imageUrl: string | null | undefined,
  options: DominantColorOptions = {}
) {
  if (!imageUrl) return null;

  const {
    sampleSize = DEFAULT_SAMPLE_SIZE,
    alphaThreshold = DEFAULT_ALPHA_THRESHOLD,
    quantizationStep = DEFAULT_QUANTIZATION_STEP,
  } = options;

  try {
    const image = await loadImage(imageUrl);
    const canvas = globalThis.document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    if (!context) return null;

    canvas.width = sampleSize;
    canvas.height = sampleSize;
    context.drawImage(image, 0, 0, sampleSize, sampleSize);

    const { data } = context.getImageData(0, 0, sampleSize, sampleSize);
    const buckets = new Map<string, ColorBucket>();

    for (let index = 0; index < data.length; index += 4) {
      const alpha = data[index + 3];
      if (alpha < alphaThreshold) continue;

      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];

      const key = [
        quantizeChannel(r, quantizationStep),
        quantizeChannel(g, quantizationStep),
        quantizeChannel(b, quantizationStep),
      ].join("-");

      const bucket = buckets.get(key);

      if (bucket) {
        bucket.count += 1;
        bucket.r += r;
        bucket.g += g;
        bucket.b += b;
        continue;
      }

      buckets.set(key, {
        count: 1,
        r,
        g,
        b,
      });
    }

    const bucketEntries = Array.from(buckets.values()).map((bucket) => {
      const color = {
        r: bucket.r / bucket.count,
        g: bucket.g / bucket.count,
        b: bucket.b / bucket.count,
      };
      const metrics = getColorMetrics(color);

      return {
        bucket,
        color,
        metrics,
        population: bucket.count / (sampleSize * sampleSize),
      };
    });

    const sortedBucketEntries = bucketEntries.toSorted((a, b) => {
      return b.bucket.count - a.bucket.count;
    });
    const dominantBucket = sortedBucketEntries[0];

    if (!dominantBucket) return null;

    const accentCandidates = sortedBucketEntries.filter((entry) => {
      return (
        entry.population >= 0.015 &&
        entry.metrics.saturation >= 0.22 &&
        entry.metrics.chroma >= 32 &&
        entry.metrics.lightness >= 0.12 &&
        entry.metrics.lightness <= 0.82 &&
        entry.metrics.value >= 0.18
      );
    });

    const accentSafeCandidates = sortedBucketEntries.filter((entry) => {
      return (
        entry.population >= 0.008 &&
        entry.metrics.saturation >= 0.12 &&
        entry.metrics.chroma >= 18 &&
        entry.metrics.lightness >= 0.08 &&
        entry.metrics.lightness <= 0.88
      );
    });

    const sortByVibrancy = (candidates: typeof bucketEntries) => {
      return [...candidates].sort((a, b) => {
        const aLightnessPenalty = Math.abs(a.metrics.lightness - 0.52);
        const bLightnessPenalty = Math.abs(b.metrics.lightness - 0.52);
        const aScore =
          a.metrics.saturation * 4.2 +
          (a.metrics.chroma / 255) * 3.4 +
          a.population * 1.8 -
          aLightnessPenalty * 1.4;
        const bScore =
          b.metrics.saturation * 4.2 +
          (b.metrics.chroma / 255) * 3.4 +
          b.population * 1.8 -
          bLightnessPenalty * 1.4;

        if (bScore !== aScore) return bScore - aScore;
        if (b.population !== a.population) return b.population - a.population;

        return aLightnessPenalty - bLightnessPenalty;
      });
    };

    const selectedEntry =
      sortByVibrancy(accentCandidates)[0] ??
      sortByVibrancy(accentSafeCandidates)[0] ??
      dominantBucket;

    return rgbToHex(boostAccentColor(selectedEntry.color));
  } catch {
    return null;
  }
}
