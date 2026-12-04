import { getDominantColorFromImage } from "../helpers";
import { useEffect, useState } from "react";

const dominantColorCache = new Map<string, string | null>();
const inFlightRequests = new Map<string, Promise<string | null>>();
const MAX_CONCURRENT_EXTRACTIONS = 3;
let activeExtractions = 0;
const pendingQueue: Array<() => void> = [];

function scheduleExtraction(imageUrl: string): Promise<string | null> {
  const existing = inFlightRequests.get(imageUrl);
  if (existing) return existing;

  const promise = new Promise<string | null>((resolve) => {
    const run = () => {
      activeExtractions += 1;
      getDominantColorFromImage(imageUrl)
        .then((color) => {
          dominantColorCache.set(imageUrl, color);
          resolve(color);
        })
        .catch(() => {
          dominantColorCache.set(imageUrl, null);
          resolve(null);
        })
        .finally(() => {
          activeExtractions -= 1;
          inFlightRequests.delete(imageUrl);
          const next = pendingQueue.shift();
          if (next) {
            setTimeout(next, 0);
          }
        });
    };

    if (activeExtractions < MAX_CONCURRENT_EXTRACTIONS) {
      run();
    } else {
      pendingQueue.push(run);
    }
  });

  inFlightRequests.set(imageUrl, promise);
  return promise;
}

export function useDominantColor(imageUrl: string | null) {
  const [dominantColor, setDominantColor] = useState<string | null>(() => {
    if (!imageUrl) return null;
    return dominantColorCache.get(imageUrl) ?? null;
  });

  useEffect(() => {
    if (!imageUrl) {
      setDominantColor(null);
      return;
    }

    if (dominantColorCache.has(imageUrl)) {
      setDominantColor(dominantColorCache.get(imageUrl) ?? null);
      return;
    }

    let isMounted = true;

    scheduleExtraction(imageUrl).then((nextColor) => {
      if (!isMounted) return;
      setDominantColor(nextColor);
    });

    return () => {
      isMounted = false;
    };
  }, [imageUrl]);

  return dominantColor;
}
