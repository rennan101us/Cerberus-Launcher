import { useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  MuteIcon,
  ScreenFullIcon,
  ScreenNormalIcon,
  SyncIcon,
  UnmuteIcon,
  XIcon,
  ChevronDownIcon,
  PlayIcon,
} from "@primer/octicons-react";
import type { EmbeddedCloudSessionState } from "@types";

export function EmbeddedCloudPlayerShell() {
  const [session, setSession] = useState<EmbeddedCloudSessionState | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.electron
      .cloudEmbeddedGetState()
      .then((initial) => setSession(initial))
      .catch(() => {});

    return window.electron.onEmbeddedCloudSessionChanged((next) => {
      setSession(next);
    });
  }, []);

  useEffect(() => {
    if (!session?.active || !session.visible) return;

    const syncBounds = () => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      void window.electron.cloudEmbeddedSetBounds({
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };

    syncBounds();
    const rafId = requestAnimationFrame(syncBounds);

    const observer = new ResizeObserver(syncBounds);
    if (viewportRef.current) {
      observer.observe(viewportRef.current);
    }
    window.addEventListener("resize", syncBounds);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", syncBounds);
    };
  }, [session?.active, session?.visible, session?.isFullscreen]);

  if (!session?.active) return null;

  // Minimized pill so user can browse Cerberus Library while GFN stays live inside the app
  if (!session.visible) {
    return (
      <div
        style={{
          position: "fixed",
          bottom: 20,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 9500,
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "8px 14px",
          borderRadius: 999,
          background: "rgba(15, 20, 26, 0.94)",
          border: "1px solid rgba(118, 185, 0, 0.55)",
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
          color: "#ffffff",
          fontSize: 13,
          backdropFilter: "blur(12px)",
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: "#76b900",
            display: "inline-block",
          }}
        />
        <span style={{ fontWeight: 600 }}>GeForce NOW</span>
        <span style={{ opacity: 0.78, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {session.title}
        </span>
        <button
          type="button"
          onClick={() => void window.electron.cloudEmbeddedSetVisible(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 10px",
            borderRadius: 999,
            border: "none",
            background: "#76b900",
            color: "#091100",
            fontWeight: 700,
            fontSize: 12,
            cursor: "pointer",
          }}
        >
          <PlayIcon size={12} />
          Voltar ao Jogo
        </button>
        <button
          type="button"
          title="Encerrar sessão"
          onClick={() => void window.electron.cloudEmbeddedClose()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 26,
            height: 26,
            borderRadius: "50%",
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(255,255,255,0.06)",
            color: "#ffffff",
            cursor: "pointer",
          }}
        >
          <XIcon size={13} />
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        position: "fixed",
        top: session.isFullscreen ? 0 : 38,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9400,
        display: "flex",
        flexDirection: "column",
        background: "#090b0f",
      }}
    >
      <div
        style={{
          height: 44,
          minHeight: 44,
          padding: "0 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          background: "linear-gradient(90deg, #0d140a 0%, #11161d 100%)",
          borderBottom: "1px solid rgba(118, 185, 0, 0.32)",
          color: "#ffffff",
          userSelect: "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <span
            style={{
              padding: "2px 8px",
              borderRadius: 6,
              background: "rgba(118, 185, 0, 0.2)",
              border: "1px solid rgba(118, 185, 0, 0.5)",
              color: "#9be61e",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.04em",
            }}
          >
            GEFORCE NOW
          </span>
          <strong
            style={{
              fontSize: 13,
              fontWeight: 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {session.title}
          </strong>
          {session.awdlDisabled && (
            <span
              style={{
                padding: "2px 7px",
                borderRadius: 999,
                background: "rgba(34, 197, 94, 0.16)",
                border: "1px solid rgba(34, 197, 94, 0.4)",
                color: "#86efac",
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              Anti-Lag AWDL0
            </span>
          )}
          {session.inactivityWarning && (
            <span
              style={{
                padding: "2px 8px",
                borderRadius: 999,
                background: "rgba(239, 68, 68, 0.22)",
                border: "1px solid rgba(239, 68, 68, 0.6)",
                color: "#fca5a5",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              Inatividade: encerrando em 60s!
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {session.mode === "login" && (
            <button
              type="button"
              onClick={() => void window.electron.cloudEmbeddedClose()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 11px",
                borderRadius: 6,
                border: "none",
                background: "#76b900",
                color: "#091100",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              <CheckIcon size={13} />
              Concluir Login
            </button>
          )}

          {session.mode === "game" && (
            <button
              type="button"
              title="Voltar para a biblioteca (mantém o jogo rodando)"
              onClick={() => void window.electron.cloudEmbeddedSetVisible(false)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "5px 10px",
                borderRadius: 6,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(255,255,255,0.06)",
                color: "#ffffff",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              <ChevronDownIcon size={13} />
              Biblioteca
            </button>
          )}

          <button
            type="button"
            title={session.isMuted ? "Desmutar áudio" : "Mutar áudio"}
            onClick={() => void window.electron.cloudEmbeddedToggleMute()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 30,
              height: 28,
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.14)",
              background: session.isMuted
                ? "rgba(239, 68, 68, 0.25)"
                : "rgba(255,255,255,0.06)",
              color: "#ffffff",
              cursor: "pointer",
            }}
          >
            {session.isMuted ? <MuteIcon size={14} /> : <UnmuteIcon size={14} />}
          </button>

          <button
            type="button"
            title="Recarregar"
            onClick={() => void window.electron.cloudEmbeddedReload()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 30,
              height: 28,
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(255,255,255,0.06)",
              color: "#ffffff",
              cursor: "pointer",
            }}
          >
            <SyncIcon size={13} />
          </button>

          <button
            type="button"
            title={session.isFullscreen ? "Sair da Tela Cheia" : "Tela Cheia"}
            onClick={() => void window.electron.cloudEmbeddedToggleFullscreen()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 30,
              height: 28,
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(255,255,255,0.06)",
              color: "#ffffff",
              cursor: "pointer",
            }}
          >
            {session.isFullscreen ? (
              <ScreenNormalIcon size={13} />
            ) : (
              <ScreenFullIcon size={13} />
            )}
          </button>

          <button
            type="button"
            title="Fechar sessão GeForce NOW"
            onClick={() => void window.electron.cloudEmbeddedClose()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "5px 10px",
              borderRadius: 6,
              border: "1px solid rgba(239, 68, 68, 0.4)",
              background: "rgba(239, 68, 68, 0.16)",
              color: "#fecaca",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <XIcon size={13} />
            Encerrar
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        style={{
          flex: 1,
          width: "100%",
          background: "#090b0f",
        }}
      />
    </div>
  );
}
