import { useEffect, useState } from "react";
import { Button, HorizontalFocusGroup, NavigationLayer } from "../common";
import { useBrowserOverlayGuard } from "../../stores/browser-overlay-guard.store";

interface LauncherStatusPayload {
  gameKey?: string;
  status?: string;
  detail?: string | null;
}

export function GameLauncherProgressOverlay() {
  const [payload, setPayload] = useState<LauncherStatusPayload | null>(null);
  const isDone =
    payload?.status === "game_started" ||
    payload?.status === "compatibility_layer_ready";
  const isVisible = Boolean(payload && !isDone);

  useBrowserOverlayGuard(isVisible, "bp-game-launcher-progress");

  useEffect(() => {
    const unsub = window.electron?.onGameLauncherStatus?.(
      (next: LauncherStatusPayload) => {
        if (!next) return;
        if (next.status === "game_started") {
          setPayload(null);
          return;
        }
        setPayload(next);
      }
    );
    return () => {
      unsub?.();
    };
  }, []);

  if (!isVisible || !payload) return null;

  const isError = Boolean(payload.status?.includes("failed"));

  return (
    <NavigationLayer
      layerId="bp-game-launcher-progress-layer"
      rootRegionId="bp-game-launcher-progress-region"
      initialFocusId="bp-game-launcher-close-btn"
    >
      <div
        role="status"
        aria-live="polite"
        style={{
          position: "fixed",
          right: "24px",
          bottom: "56px",
          zIndex: 95,
          width: "min(400px, 90vw)",
          padding: "16px 18px",
          borderRadius: "14px",
          background: "rgba(18, 18, 24, 0.96)",
          border: isError
            ? "1px solid rgba(239, 68, 68, 0.6)"
            : "1px solid rgba(168, 85, 247, 0.5)",
          color: "#fff",
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: "14px" }}>
          {isError ? "Falha ao iniciar o jogo" : "Iniciando jogo..."}
        </div>
        <div style={{ fontSize: "13px", opacity: 0.85 }}>
          {payload.detail || payload.status || "Preparando..."}
        </div>
        <HorizontalFocusGroup
          regionId="bp-game-launcher-progress-region"
          style={{ display: "flex", justifyContent: "flex-end" }}
        >
          <Button
            focusId="bp-game-launcher-close-btn"
            variant={isError ? "primary" : "secondary"}
            size="small"
            onClick={() => setPayload(null)}
          >
            Fechar
          </Button>
        </HorizontalFocusGroup>
      </div>
    </NavigationLayer>
  );
}
