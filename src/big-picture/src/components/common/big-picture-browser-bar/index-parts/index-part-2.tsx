import { useMusicPlayerOverlayStore } from "../../../../stores/music-player-overlay.store";
import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { useLocation } from "react-router-dom";
import { ArrowLeftIcon, ArrowRightIcon, ArrowsClockwiseIcon, GameControllerIcon, HouseIcon, PlusIcon, ShieldCheckIcon, ShieldSlashIcon, TranslateIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "../../button";
import { FocusItem } from "../../focus-item";
import { HorizontalFocusGroup } from "../../horizontal-focus-group";
import { useNavigationScreenActions } from "../../../../hooks";
import { isShareButtonPressed } from "../../../../helpers/share-button";
import { formatModShortcut, getPrimaryModLabel, isPrimaryModEvent } from "../../../../helpers/keyboard-shortcuts";
import { NavigationService } from "../../../../services";
import { useInputModeStore, useVirtualKeyboardStore } from "../../../../stores";
import { useBrowserOverlayGuardStore } from "../../../../stores/browser-overlay-guard.store";
import { useBrowserGamepadController } from "../use-browser-gamepad-controller";
import { BrowserOverlays } from "../browser-overlays";
import { requestCloseBrowserTab } from "../browser-close-confirm";
import "../styles.scss";
import { normalizeUrlInput } from "./index-part-1";
import type { BrowserStatePayload } from "./index-part-1";

export function BigPictureBrowserBar({
  contentRef,
}: Readonly<{ contentRef: RefObject<HTMLElement | null> }>) {
  const { pathname } = useLocation();
  const inputMode = useInputModeStore((s) => s.mode);
  const isGamepadInput = inputMode === "gamepad";
  const hasBlockingOverlay = useBrowserOverlayGuardStore(
    (s) => s.activeOverlayIds.size > 0
  );
  const setBrowserInputState = useBrowserOverlayGuardStore(
    (s) => s.setBrowserInputState
  );
  const [state, setState] = useState<BrowserStatePayload>({
    tabs: [],
    activeTabId: null,
  });
  const [urlDraft, setUrlDraft] = useState("");
  const [barFocused, setBarFocused] = useState(false);
  const [isChromeHidden, setIsChromeHidden] = useState(false);
  const [isCloudFullscreenHidden, setIsCloudFullscreenHidden] = useState(false);
  const urlInputRef = useRef<HTMLInputElement>(null);

  const originFocusRef = useRef<string | null>(null);
  const hadActiveTabRef = useRef(false);

  const activeTab = state.tabs.find((t) => t.id === state.activeTabId) ?? null;
  const isCloudTab = Boolean(
    activeTab?.isCloudGame || (activeTab?.url && /luna\.amazon\.|xbox\.com\/.*play|play\.geforcenow\.com/i.test(activeTab.url))
  );
  const showBrowserChrome = !isChromeHidden && !isCloudFullscreenHidden;
  const showFooter = Boolean(state.activeTabId && showBrowserChrome);

  useEffect(() => {
    const navigation = NavigationService.getInstance();
    const hasActiveTab = Boolean(state.activeTabId);
    if (!hadActiveTabRef.current && hasActiveTab) {
      originFocusRef.current = navigation.getCurrentFocusId();
    }
    setBarFocused(false);
    if (hadActiveTabRef.current && !hasActiveTab) {
      setIsChromeHidden(false);
      setIsCloudFullscreenHidden(false);
      void window.electron?.browser?.focusHostWindow?.();
      const origin = originFocusRef.current;
      if (origin) requestAnimationFrame(() => navigation.setFocus(origin));
    }
    hadActiveTabRef.current = hasActiveTab;
  }, [state.activeTabId]);

  const blurUrlInput = useCallback(() => {
    urlInputRef.current?.blur();
  }, []);

  const revealChrome = useCallback(() => {
    setIsChromeHidden(false);
    setIsCloudFullscreenHidden(false);
  }, []);

  const handleToggleCloudFullscreen = useCallback(() => {
    setIsCloudFullscreenHidden(false);
    setIsChromeHidden(false);
    setBarFocused(true);
    void window.electron?.browser?.focusHostWindow?.();
    requestAnimationFrame(() => {
      NavigationService.getInstance().setFocus("bp-browser-back-btn");
    });
  }, []);

  const { pageInputMode, setPageInputMode } = useBrowserGamepadController({
    activeTabId: state.activeTabId,
    tabs: state.tabs,
    contentRef,
    showFooter,
    hasBlockingOverlay,
    barFocused,
    setBarFocused,
    blurUrlInput,
    isCloudTab,
    onToggleCloudFullscreen: handleToggleCloudFullscreen,
    isChromeHidden,
    revealChrome,
  });
  const directGamepadMode = pageInputMode === "direct-input";

  // Sync browser active & toolbar focus state so NavigationInputProvider isolates gamepad input
  useEffect(() => {
    setBrowserInputState({
      isBrowserActive: Boolean(state.activeTabId && !hasBlockingOverlay),
      isBrowserToolbarFocused: Boolean(state.activeTabId && barFocused),
      isCloudTab,
    });
  }, [barFocused, hasBlockingOverlay, isCloudTab, setBrowserInputState, state.activeTabId]);

  useEffect(() => {
    return () => {
      setBrowserInputState({
        isBrowserActive: false,
        isBrowserToolbarFocused: false,
        isCloudTab: false,
      });
    };
  }, [setBrowserInputState]);

  // Share button toggles the browser chrome (bar + footer) while a tab is open
  useEffect(() => {
    if (!state.activeTabId || hasBlockingOverlay) return;
    let raf = 0;
    let prevShare = false;
    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      const share = isShareButtonPressed(pad?.buttons);
      if (share && !prevShare) {
        urlInputRef.current?.blur();
        setBarFocused(false);
        setIsChromeHidden((prev) => !prev);
      }
      prevShare = share;

      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [hasBlockingOverlay, state.activeTabId]);

  useEffect(() => {
    const syncFs = () => {
      if (isCloudTab && document.fullscreenElement) {
        setIsCloudFullscreenHidden(!barFocused);
      } else {
        setIsCloudFullscreenHidden(false);
      }
    };
    syncFs();
    document.addEventListener("fullscreenchange", syncFs);
    return () => document.removeEventListener("fullscreenchange", syncFs);
  }, [barFocused, isCloudTab]);

  useEffect(() => {
    if (activeTab?.url) {
      setUrlDraft(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url]);

  useEffect(() => {
    const browserApi = window.electron?.browser;
    if (!browserApi) return;

    browserApi
      .getState()
      .then((res) => {
        if (res) {
          setState({
            tabs: res.tabs ?? [],
            activeTabId: res.activeTabId ?? null,
          });
        }
      })
      .catch(() => {});

    const unsub = browserApi.onTabsUpdated((next) => {
      setState({
        tabs: next.tabs ?? [],
        activeTabId: next.activeTabId ?? null,
      });
    });

    return () => {
      unsub?.();
    };
  }, []);

  useEffect(() => {
    if (state.activeTabId) {
      void window.electron?.browser?.activateTab(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const syncBounds = useCallback(() => {
    if (!state.activeTabId || !contentRef.current) return;
    const rect = contentRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const footerHeight = showFooter ? 36 : 0;
    void window.electron?.browser?.setBounds({
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.max(100, Math.round(rect.height - footerHeight)),
    });
  }, [contentRef, showFooter, state.activeTabId]);

  useEffect(() => {
    if (!state.activeTabId || !contentRef.current) return;
    syncBounds();
    const raf = requestAnimationFrame(syncBounds);
    const observer = new ResizeObserver(() => {
      syncBounds();
    });
    observer.observe(contentRef.current);
    window.addEventListener("resize", syncBounds);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", syncBounds);
    };
  }, [
    contentRef,
    hasBlockingOverlay,
    state.activeTabId,
    state.tabs.length,
    syncBounds,
  ]);

  const handleFocusUrlBar = useCallback(() => {
    setBarFocused(true);
    void window.electron?.browser?.focusHostWindow?.();
    NavigationService.getInstance().setFocus("bp-browser-url-input");
    urlInputRef.current?.focus();
    requestAnimationFrame(() => {
      if (urlInputRef.current) {
        useVirtualKeyboardStore.getState().openKeyboard?.(urlInputRef.current);
      }
    });
  }, []);

  // Universal cross-platform keyboard shortcuts for internal browser (no F1-F12 keys)
  useEffect(() => {
    if (!state.activeTabId || hasBlockingOverlay) return;

    const sendInput = (
      window.electron?.browser as unknown as {
        sendInputEvent?: (payload: Record<string, unknown>) => Promise<void>;
      }
    )?.sendInputEvent;

    const cycleTab = (delta: 1 | -1) => {
      if (state.tabs.length <= 1) return;
      const idx = state.tabs.findIndex((t) => t.id === state.activeTabId);
      if (idx < 0) return;
      const next =
        state.tabs[(idx + delta + state.tabs.length) % state.tabs.length];
      if (next) void window.electron?.browser?.activateTab(next.id);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = isPrimaryModEvent(event);

      if (mod && event.shiftKey && key === "h") {
        event.preventDefault();
        setIsChromeHidden((prev) => {
          const next = !prev;
          if (next) setBarFocused(false);
          return next;
        });
        return;
      }

      if (mod && key === "l") {
        event.preventDefault();
        setIsChromeHidden(false);
        handleFocusUrlBar();
        return;
      }

      if (mod && key === "k") {
        event.preventDefault();
        setIsChromeHidden(false);
        setBarFocused((prev) => {
          const next = !prev;
          if (next) {
            NavigationService.getInstance().setFocus("bp-browser-back-btn");
          } else {
            urlInputRef.current?.blur();
          }
          return next;
        });
        return;
      }

      if (mod && key === "r") {
        event.preventDefault();
        void window.electron?.browser?.navigate?.(state.activeTabId!, "reload");
        return;
      }

      if (
        (event.altKey && event.key === "ArrowLeft") ||
        (mod && event.key === "[")
      ) {
        event.preventDefault();
        void window.electron?.browser?.navigate?.(state.activeTabId!, "back");
        return;
      }

      if (
        (event.altKey && event.key === "ArrowRight") ||
        (mod && event.key === "]")
      ) {
        event.preventDefault();
        void window.electron?.browser?.navigate?.(
          state.activeTabId!,
          "forward"
        );
        return;
      }

      if (event.ctrlKey && event.key === "Tab") {
        event.preventDefault();
        cycleTab(event.shiftKey ? -1 : 1);
        return;
      }

      if (mod && (event.key === "=" || event.key === "+")) {
        event.preventDefault();
        void sendInput?.({ type: "zoom", delta: 0.5 });
        return;
      }

      if (mod && event.key === "-") {
        event.preventDefault();
        void sendInput?.({ type: "zoom", delta: -0.5 });
        return;
      }

      if (event.altKey && key === "a") {
        event.preventDefault();
        void window.electron?.browser?.toggleAdblock?.(state.activeTabId!);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleFocusUrlBar, hasBlockingOverlay, state.activeTabId, state.tabs]);

  const handleUrlSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!state.activeTabId) return;
    const normalized = normalizeUrlInput(urlDraft);
    if (!normalized) return;
    void window.electron?.browser?.navigate?.(
      state.activeTabId,
      "url",
      normalized
    );
    urlInputRef.current?.blur();
    setBarFocused(false);
  };

  useNavigationScreenActions(
    state.activeTabId && !hasBlockingOverlay
      ? {
          press: {
            a: () => {
              if (directGamepadMode || barFocused) return false;
              return true;
            },
            b: () => {
              if (barFocused) {
                setBarFocused(false);
                urlInputRef.current?.blur();
                return true;
              }
              if (directGamepadMode) return false;
              void window.electron?.browser?.navigate?.(
                state.activeTabId!,
                "back"
              );
              return true;
            },
            y: () => {
              if (directGamepadMode) return false;
              void window.electron?.browser?.navigate?.(
                state.activeTabId!,
                "reload"
              );
              return true;
            },
          },
        }
      : {}
  );

  if (state.tabs.length === 0) return null;

  return (
    <>
      <BrowserOverlays activeTabId={state.activeTabId} />
      {showBrowserChrome ? (
        <>
          <HorizontalFocusGroup
            regionId="bp-browser-bar-region"
            className="bp-browser-bar"
          >
            <Button
              focusId="bp-browser-home-btn"
              variant="secondary"
              size="small"
              icon={<HouseIcon size={16} />}
              onClick={() => void window.electron?.browser?.activateTab(null)}
            >
              Cerberus
            </Button>

            {isCloudTab && barFocused && (
              <Button
                focusId="bp-browser-music-btn"
                variant="secondary"
                size="small"
                onClick={() => {
                  const tabId = state.activeTabId;
                  useMusicPlayerOverlayStore.getState().show(() => {
                    setBarFocused(false);
                    void window.electron?.browser?.activateTab?.(tabId);
                  });
                }}
              >
                Música
              </Button>
            )}

            <div className="bp-browser-bar__tabs">
              {state.tabs.map((tab) => {
                const isActive = tab.id === state.activeTabId;
                const activate = () => {
                  if (tab.isCloudGame) setBarFocused(false);
                  void window.electron?.browser?.activateTab(tab.id);
                };
                return (
                  <FocusItem
                    key={tab.id}
                    id={`bp-browser-tab-${tab.id}`}
                    actions={{
                      primary: activate,
                      press: {
                        x: () => requestCloseBrowserTab(tab.id),
                      },
                    }}
                    asChild
                  >
                    <div
                      className={`bp-browser-bar__tab ${
                        isActive ? "bp-browser-bar__tab--active" : ""
                      }`}
                      onClick={activate}
                    >
                      <span className="bp-browser-bar__tab-title">
                        {tab.title || tab.url}
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        title="Fechar aba"
                        onClick={(e) => {
                          e.stopPropagation();
                          void window.electron?.browser?.closeTab(tab.id);
                        }}
                      >
                        <XIcon size={14} />
                      </span>
                    </div>
                  </FocusItem>
                );
              })}
              <Button
                focusId="bp-browser-new-tab-btn"
                variant="secondary"
                size="icon"
                title="Nova aba"
                aria-label="Nova aba"
                onClick={() =>
                  void window.electron?.browser?.openTab(
                    "https://www.google.com"
                  )
                }
              >
                <PlusIcon size={16} />
              </Button>
            </div>

            {state.activeTabId ? (
              <div className="bp-browser-bar__actions">
                <form
                  onSubmit={handleUrlSubmit}
                  style={{ display: "flex", alignItems: "center", gap: "6px" }}
                >
                  <FocusItem
                    id="bp-browser-url-input"
                    actions={{ primary: handleFocusUrlBar }}
                    asChild
                  >
                    <input
                      ref={urlInputRef}
                      type="text"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="Digite uma URL ou pesquisa..."
                      aria-label="Endereço do navegador"
                      style={{
                        width: "220px",
                        height: "32px",
                        borderRadius: "8px",
                        border: "1px solid rgba(255,255,255,0.16)",
                        background: "rgba(0,0,0,0.35)",
                        color: "#fff",
                        padding: "0 10px",
                        fontSize: "12px",
                      }}
                    />
                  </FocusItem>
                </form>

                <Button
                  focusId="bp-browser-back-btn"
                  variant="secondary"
                  size="icon"
                  onClick={() =>
                    void window.electron?.browser?.navigate?.(
                      state.activeTabId!,
                      "back"
                    )
                  }
                >
                  <ArrowLeftIcon size={16} />
                </Button>
                <Button
                  focusId="bp-browser-forward-btn"
                  variant="secondary"
                  size="icon"
                  onClick={() =>
                    void window.electron?.browser?.navigate?.(
                      state.activeTabId!,
                      "forward"
                    )
                  }
                >
                  <ArrowRightIcon size={16} />
                </Button>
                <Button
                  focusId="bp-browser-reload-btn"
                  variant="secondary"
                  size="icon"
                  onClick={() =>
                    void window.electron?.browser?.navigate?.(
                      state.activeTabId!,
                      "reload"
                    )
                  }
                >
                  <ArrowsClockwiseIcon size={16} />
                </Button>
                <Button
                  focusId="bp-browser-direct-input-btn"
                  variant={directGamepadMode ? "primary" : "secondary"}
                  size="icon"
                  title={
                    directGamepadMode
                      ? "Sair da Entrada Direta"
                      : "Ativar Entrada Direta (setas para a página)"
                  }
                  aria-label="Alternar Entrada Direta"
                  onClick={() =>
                    setPageInputMode((prev) =>
                      prev === "direct-input" ? "cursor" : "direct-input"
                    )
                  }
                >
                  <GameControllerIcon size={16} />
                </Button>
                <Button
                  focusId="bp-browser-adblock-btn"
                  variant={
                    activeTab?.adblockEnabled !== false
                      ? "primary"
                      : "secondary"
                  }
                  size="icon"
                  title={
                    activeTab?.adblockEnabled !== false
                      ? `AdBlock ativo${activeTab?.blockedCount ? ` (${activeTab.blockedCount} bloqueados)` : ""}`
                      : "AdBlock desativado"
                  }
                  aria-label={
                    activeTab?.adblockEnabled !== false
                      ? "Desativar AdBlock"
                      : "Ativar AdBlock"
                  }
                  onClick={() =>
                    void window.electron?.browser?.toggleAdblock?.(
                      state.activeTabId!
                    )
                  }
                >
                  {activeTab?.adblockEnabled !== false ? (
                    <ShieldCheckIcon size={16} weight="fill" />
                  ) : (
                    <ShieldSlashIcon size={16} />
                  )}
                </Button>
                <Button
                  focusId="bp-browser-translate-btn"
                  variant={
                    activeTab?.url?.includes("translate.google.com/translate")
                      ? "primary"
                      : "secondary"
                  }
                  size="icon"
                  title={
                    activeTab?.url?.includes("translate.google.com/translate")
                      ? "Mostrar página original"
                      : "Traduzir página"
                  }
                  aria-label="Traduzir página"
                  onClick={() => {
                    const currentUrl = activeTab?.url;
                    if (!currentUrl || !state.activeTabId) return;
                    try {
                      const parsed = new URL(currentUrl);
                      if (
                        parsed.hostname.includes("translate.google.") &&
                        parsed.searchParams.get("u")
                      ) {
                        const original = parsed.searchParams.get("u")!;
                        void window.electron?.browser?.navigate?.(
                          state.activeTabId,
                          "url",
                          original
                        );
                        return;
                      }
                    } catch {}
                    const targetLang =
                      (navigator.language || "pt").split("-")[0] || "pt";
                    const translateUrl = `https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(
                      targetLang
                    )}&u=${encodeURIComponent(currentUrl)}`;
                    void window.electron?.browser?.navigate?.(
                      state.activeTabId,
                      "url",
                      translateUrl
                    );
                  }}
                >
                  <TranslateIcon size={16} />
                </Button>
                <Button
                  focusId="bp-browser-close-tab-btn"
                  variant="secondary"
                  size="small"
                  title="Fechar aba atual"
                  aria-label="Fechar aba atual"
                  onClick={() => requestCloseBrowserTab(state.activeTabId)}
                >
                  <XIcon size={14} />
                  <span>
                    {isGamepadInput ? "[X] Fechar aba" : "Fechar aba"}
                  </span>
                </Button>
              </div>
            ) : null}
          </HorizontalFocusGroup>
          {activeTab?.url &&
          /accounts\.google\.com.*(rejected|disallowed_useragent|signin\/rejected)/i.test(
            activeTab.url
          ) ? (
            <div
              className="bp-browser-bar__direct-badge"
              role="alert"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <span>
                O Google bloqueou o login embutido. Use sua conta NVIDIA direta
                ou abra no navegador do sistema:
              </span>
              <Button
                focusId="bp-browser-open-system-oauth-btn"
                variant="primary"
                size="small"
                onClick={() => {
                  void window.electron?.browser?.openInSystemBrowser?.(
                    activeTab.url
                  );
                }}
              >
                Abrir no Navegador
              </Button>
            </div>
          ) : null}
          {showFooter ? (
            <div
              className="bp-browser-bar__footer"
              role="status"
              aria-live="polite"
            >
              {isGamepadInput ? (
                isCloudTab ? (
                  <>
                    <span className="bp-browser-bar__hint">
                      <b>Select + Menu</b> {barFocused ? "Voltar ao jogo" : "Abrir barra"}
                    </span>
                    {barFocused && (
                      <>
                        <span className="bp-browser-bar__hint"><b>LB / RB</b> Navegar na barra</span>
                        <span className="bp-browser-bar__hint"><b>X</b> Fechar aba</span>
                      </>
                    )}
                  </>
                ) : (
                <>
                  <span className="bp-browser-bar__hint">
                    <b>L-Stick</b> Cursor
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>R-Stick</b> Rolar
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>A</b> Clicar
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>B</b> {barFocused ? "Voltar à página" : "Voltar"}
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>LB / RB</b> Navegar barra
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>X</b> Fechar aba
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>Y</b> Recarregar
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>Select + Menu</b> {barFocused ? "Voltar à página" : "Abrir barra"}
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>Share</b> Ocultar barra
                  </span>
                </>
                )
              ) : (
                <>
                  <span className="bp-browser-bar__hint">
                    <b>Alt+← / →</b> Voltar/Avançar
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>{formatModShortcut("R")}</b> Recarregar
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>{formatModShortcut("L")}</b> URL
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>Ctrl+Tab</b> Trocar aba
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>{formatModShortcut("K")}</b>{" "}
                    {barFocused ? "Sair da barra" : "Barra"}
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>Alt+A</b> AdBlock
                  </span>
                  <span className="bp-browser-bar__hint">
                    <b>{getPrimaryModLabel()}+Shift+H</b> Ocultar barra
                  </span>
                </>
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
