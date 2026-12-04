import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import cn from "classnames";
import { useInputModeStore } from "../../../stores/input-mode.store";
import { isShareButtonPressed } from "../../../helpers/share-button";
import {
  formatModShortcut,
  getPrimaryModLabel,
} from "../../../helpers/keyboard-shortcuts";
import "./styles.scss";

export type ActionGlyphKind = "a" | "b" | "x" | "y" | "shoulder" | "key";

export interface ActionHint {
  id: string;
  glyph: string;
  keyGlyph?: string;
  kind: ActionGlyphKind;
  label: string;
}

type ControllerFamily = "xbox" | "playstation" | "nintendo";

function detectControllerFamily(): ControllerFamily {
  const pads = navigator.getGamepads?.() ?? [];
  for (const pad of pads) {
    if (!pad?.connected) continue;
    const id = pad.id.toLowerCase();
    if (
      id.includes("dualsense") ||
      id.includes("dualshock") ||
      id.includes("playstation") ||
      id.includes("054c")
    ) {
      return "playstation";
    }
    if (
      id.includes("nintendo") ||
      id.includes("pro controller") ||
      id.includes("joy-con") ||
      id.includes("057e")
    ) {
      return "nintendo";
    }
  }
  return "xbox";
}

function mapFaceGlyph(
  kind: ActionGlyphKind,
  fallback: string,
  family: ControllerFamily
): string {
  if (family === "playstation") {
    if (kind === "a") return "✕";
    if (kind === "b") return "○";
    if (kind === "x") return "□";
    if (kind === "y") return "△";
    if (fallback === "LB/RB") return "L1/R1";
    if (fallback === "LT/RT") return "L2/R2";
    if (fallback === "Start" || fallback === "Menu") return "Options";
    if (fallback === "Share") return "Create";
  }
  return fallback;
}

export function ActionFooterBar({
  hints,
  modal = false,
}: Readonly<{ hints: ActionHint[]; modal?: boolean }>) {
  const inputMode = useInputModeStore((s) => s.mode);
  const [family, setFamily] = useState<ControllerFamily>(() =>
    detectControllerFamily()
  );

  useEffect(() => {
    const sync = () => setFamily(detectControllerFamily());
    window.addEventListener("gamepadconnected", sync);
    window.addEventListener("gamepaddisconnected", sync);
    return () => {
      window.removeEventListener("gamepadconnected", sync);
      window.removeEventListener("gamepaddisconnected", sync);
    };
  }, []);

  const isGamepad = inputMode === "gamepad";

  return (
    <footer
      className={cn("bp-action-footer", { "bp-action-footer--modal": modal })}
      aria-label="Atalhos de ações"
    >
      <div className="bp-action-footer__group">
        {hints.map((hint) => {
          const text = isGamepad
            ? mapFaceGlyph(hint.kind, hint.glyph, family)
            : (hint.keyGlyph ?? hint.glyph);
          const glyphKind: ActionGlyphKind = isGamepad ? hint.kind : "key";
          return (
            <span key={hint.id} className="bp-action-footer__item">
              <span
                className={cn(
                  "bp-action-footer__glyph",
                  `bp-action-footer__glyph--${glyphKind}`
                )}
              >
                {text}
              </span>
              <span>{hint.label}</span>
            </span>
          );
        })}
      </div>
    </footer>
  );
}

export function BigPictureActionFooter() {
  const { pathname } = useLocation();
  const [browserActive, setBrowserActive] = useState(false);
  const [isCloudTabFullscreen, setIsCloudTabFullscreen] = useState(false);
  const [cloudFooterForcedVisible, setCloudFooterForcedVisible] = useState(false);

  useEffect(() => {
    const browserApi = window.electron?.browser;
    if (!browserApi) return;
    const syncTab = (res?: {
      activeTabId?: string | null;
      tabs?: Array<{ id: string; url?: string }>;
    }) => {
      const activeId = res?.activeTabId ?? null;
      setBrowserActive(Boolean(activeId));
      const tab = res?.tabs?.find((t) => t.id === activeId);
      const isCloud = Boolean(
        tab?.url && /luna\.amazon\.|xbox\.com\/.*play/i.test(tab.url)
      );
      setIsCloudTabFullscreen(isCloud && Boolean(document.fullscreenElement));
      if (!isCloud) setCloudFooterForcedVisible(false);
    };
    browserApi.getState().then(syncTab).catch(() => {});
    const unsub = browserApi.onTabsUpdated(syncTab);
    const onFsChange = () => {
      browserApi.getState().then(syncTab).catch(() => {});
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      unsub?.();
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, []);

  // Share button (Xbox raw 15 / PS5 17) toggles footer visibility in fullscreen cloud gaming
  useEffect(() => {
    if (!isCloudTabFullscreen) return;
    let raf = 0;
    let prevShare = false;
    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      const share = isShareButtonPressed(pad?.buttons);
      if (share && !prevShare) {
        setCloudFooterForcedVisible((prev) => !prev);
      }
      prevShare = share;
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [isCloudTabFullscreen]);

  const [mediaViewerState, setMediaViewerState] = useState<{
    open: boolean;
    isVideo: boolean;
  }>({ open: false, isVideo: false });

  useEffect(() => {
    const onMediaViewerState = (event: Event) => {
      const detail = (
        event as CustomEvent<{ open?: boolean; isVideo?: boolean }>
      ).detail;
      setMediaViewerState({
        open: Boolean(detail?.open),
        isVideo: Boolean(detail?.isVideo),
      });
    };
    globalThis.window.addEventListener(
      "cerberus:media-viewer-state",
      onMediaViewerState
    );
    return () =>
      globalThis.window.removeEventListener(
        "cerberus:media-viewer-state",
        onMediaViewerState
      );
  }, []);

  const hints = useMemo<ActionHint[]>(() => {
    const mod = getPrimaryModLabel();

    if (mediaViewerState.open) {
      if (mediaViewerState.isVideo) {
        return [
          { id: "mv-play", glyph: "A", keyGlyph: "Espaço", kind: "a", label: "Reproduzir/Pausar" },
          { id: "mv-mute", glyph: "X", keyGlyph: "M", kind: "x", label: "Som/Mudo" },
          { id: "mv-vol", glyph: "D-Pad ↑↓", keyGlyph: "↑ / ↓", kind: "shoulder", label: "Volume" },
          { id: "mv-seek", glyph: "D-Pad ←→", keyGlyph: "← / →", kind: "shoulder", label: "Avançar/Voltar" },
          { id: "mv-switch", glyph: "LB/RB", keyGlyph: "Shift+←→", kind: "shoulder", label: "Anterior/Próximo" },
          { id: "mv-close", glyph: "B", keyGlyph: "Esc / F", kind: "b", label: "Sair" },
        ];
      }
      return [
        { id: "mv-switch", glyph: "LB/RB", keyGlyph: "← / →", kind: "shoulder", label: "Anterior/Próximo" },
        { id: "mv-close", glyph: "B", keyGlyph: "Esc / F", kind: "b", label: "Sair" },
      ];
    }

    if (browserActive) {
      return [
        { id: "cursor", glyph: "LS", keyGlyph: "Mouse", kind: "shoulder", label: "Cursor" },
        { id: "click", glyph: "A", keyGlyph: "Clique", kind: "a", label: "Clicar" },
        { id: "back", glyph: "B", keyGlyph: "Alt+←", kind: "b", label: "Voltar" },
        { id: "reload", glyph: "X", keyGlyph: formatModShortcut("R"), kind: "x", label: "Recarregar" },
        { id: "url", glyph: "Y", keyGlyph: formatModShortcut("L"), kind: "y", label: "URL" },
        { id: "tabs", glyph: "LB/RB", keyGlyph: "Ctrl+Tab", kind: "shoulder", label: "Abas" },
        { id: "scroll", glyph: "RS", keyGlyph: "Scroll", kind: "shoulder", label: "Rolar" },
        { id: "zoom", glyph: "LT/RT", keyGlyph: `${mod}±`, kind: "shoulder", label: "Zoom" },
        { id: "bar", glyph: "Start", keyGlyph: formatModShortcut("K"), kind: "shoulder", label: "Barra" },
        { id: "mode", glyph: "L3", keyGlyph: "Alt+M", kind: "shoulder", label: "Modo Direto" },
        { id: "adblock", glyph: "R3", keyGlyph: "Alt+A", kind: "shoulder", label: "AdBlock" },
        { id: "hide-bar", glyph: "Share", keyGlyph: `${mod}+Shift+H`, kind: "shoulder", label: "Ocultar barra" },
      ];
    }

    const base: ActionHint[] = [
      { id: "nav", glyph: "D-Pad", keyGlyph: "Setas", kind: "shoulder", label: "Navegar" },
      { id: "select", glyph: "A", keyGlyph: "Enter", kind: "a", label: "Selecionar" },
      { id: "back", glyph: "B", keyGlyph: "Esc", kind: "b", label: "Voltar" },
    ];

    if (
      pathname.includes("/library") ||
      pathname.includes("/home") ||
      pathname.includes("/catalogue") ||
      pathname === "/big-picture"
    ) {
      base.push({
        id: "options",
        glyph: "Y",
        keyGlyph: "Y",
        kind: "y",
        label: "Opções do jogo",
      });
    }
    if (pathname.includes("/downloads")) {
      base.push({ id: "dl-opt", glyph: "X", keyGlyph: "X", kind: "x", label: "Opções do Download" });
    }
    if (pathname.includes("/music")) {
      base.push({ id: "music-opt", glyph: "Menu", keyGlyph: "Clique Dir.", kind: "shoulder", label: "Opções" });
    }
    if (pathname.includes("/settings")) {
      base.push({ id: "tabs", glyph: "LB/RB", keyGlyph: "[ / ]", kind: "shoulder", label: "Seções" });
    }
    if (pathname.includes("/game/")) {
      base.push({ id: "scroll", glyph: "RS", keyGlyph: "Scroll", kind: "shoulder", label: "Rolar Página" });
    }

    base.push(
      { id: "cerberus", glyph: "L3+R3", keyGlyph: `${mod}+Alt+C`, kind: "shoulder", label: "Cerberus" },
      { id: "chat", glyph: "Select", keyGlyph: "C", kind: "shoulder", label: "Chat de Amigos" },
      { id: "search", glyph: "Share", keyGlyph: formatModShortcut("F"), kind: "shoulder", label: "Pesquisar" },
      { id: "profile", glyph: "Menu", keyGlyph: "M", kind: "shoulder", label: "Perfil" }
    );

    return base;
  }, [browserActive, mediaViewerState.isVideo, mediaViewerState.open, pathname]);

  if (isCloudTabFullscreen && !cloudFooterForcedVisible) {
    return null;
  }

  return <ActionFooterBar hints={hints} />;
}

export function ModalActionFooter(_props: Readonly<{ hasBack?: boolean }>) {
  const hints = useMemo<ActionHint[]>(
    () => [
      { id: "nav", glyph: "D-Pad", keyGlyph: "Setas", kind: "shoulder", label: "Navegar" },
      { id: "confirm", glyph: "A", keyGlyph: "Enter", kind: "a", label: "Confirmar" },
    ],
    []
  );

  return <ActionFooterBar hints={hints} modal />;
}
