import { useCallback, useEffect, useState } from "react";
import type { ApplyFixResult, GameFixStatus, GameShop } from "@types";

interface ElectronGameFixesApi {
  getGameFixStatus: (shop: GameShop, objectId: string) => Promise<GameFixStatus>;
  applyCuratedGameFix: (shop: GameShop, objectId: string, fixId?: string) => Promise<ApplyFixResult>;
  applyCustomZipGameFix: (shop: GameShop, objectId: string, zipPath: string) => Promise<ApplyFixResult>;
  rollbackGameFix: (shop: GameShop, objectId: string) => Promise<{ success: boolean; message: string }>;
}

const getElectronApi = (): ElectronGameFixesApi | null => {
  if (typeof window !== "undefined" && "electron" in (window as unknown as Record<string, unknown>)) {
    return (window as unknown as { electron: ElectronGameFixesApi }).electron;
  }
  return null;
};

export interface UseGameFixesOptions {
  shop: GameShop;
  objectId: string;
}

export function useGameFixes({ shop, objectId }: UseGameFixesOptions) {
  const [status, setStatus] = useState<GameFixStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [lastResult, setLastResult] = useState<ApplyFixResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!shop || !objectId) return;
    const api = getElectronApi();
    if (!api) return;

    setIsLoading(true);
    setError(null);
    try {
      const fixStatus = await api.getGameFixStatus(shop, objectId);
      setStatus(fixStatus);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [shop, objectId]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const applyCuratedFix = useCallback(
    async (fixId?: string) => {
      const api = getElectronApi();
      if (!api) throw new Error("Electron API unavailable");

      setIsApplying(true);
      setError(null);
      try {
        const res = await api.applyCuratedGameFix(shop, objectId, fixId);
        setLastResult(res);
        await refreshStatus();
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      } finally {
        setIsApplying(false);
      }
    },
    [shop, objectId, refreshStatus]
  );

  const applyCustomZipFix = useCallback(
    async (zipPath: string) => {
      const api = getElectronApi();
      if (!api) throw new Error("Electron API unavailable");

      setIsApplying(true);
      setError(null);
      try {
        const res = await api.applyCustomZipGameFix(shop, objectId, zipPath);
        setLastResult(res);
        await refreshStatus();
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        throw err;
      } finally {
        setIsApplying(false);
      }
    },
    [shop, objectId, refreshStatus]
  );

  const rollbackFix = useCallback(async () => {
    const api = getElectronApi();
    if (!api) throw new Error("Electron API unavailable");

    setIsApplying(true);
    setError(null);
    try {
      const res = await api.rollbackGameFix(shop, objectId);
      await refreshStatus();
      return res;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw err;
    } finally {
      setIsApplying(false);
    }
  }, [shop, objectId, refreshStatus]);

  return {
    status,
    isLoading,
    isApplying,
    lastResult,
    error,
    refreshStatus,
    applyCuratedFix,
    applyCustomZipFix,
    rollbackFix,
  };
}
