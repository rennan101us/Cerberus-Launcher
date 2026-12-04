import { useEffect, useState } from "react";
import type { GameShop } from "@types";

export function useInstallerProgress(
  shop: GameShop | undefined,
  objectId: string | undefined,
  isInstalling: boolean
): number | null {
  const [progress, setProgress] = useState<number | null>(
    isInstalling ? 0 : null
  );

  useEffect(() => {
    if (!isInstalling) {
      setProgress(null);
      return;
    }

    setProgress((prev) => (prev === null ? 0 : prev));

    const unsubscribe = globalThis.window.electron.onInstallerProgress?.(
      (payload) => {
        if (payload.shop === shop && payload.objectId === objectId) {
          setProgress(payload.progress);
        }
      }
    );

    return () => {
      unsubscribe?.();
    };
  }, [shop, objectId, isInstalling]);

  return progress;
}
