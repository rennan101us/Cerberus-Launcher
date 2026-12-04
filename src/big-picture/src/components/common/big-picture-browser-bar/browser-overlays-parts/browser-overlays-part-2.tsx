import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../button";
import { HorizontalFocusGroup } from "../../horizontal-focus-group";
import { NavigationLayer } from "../../navigation-layer";
import { VerticalFocusGroup } from "../../vertical-focus-group";
import { FocusRegionContext } from "../../../context";
import { useNavigationScreenActions } from "../../../../hooks";
import { useBrowserOverlayGuard } from "../../../../stores/browser-overlay-guard.store";
import { useVirtualKeyboardStore } from "../../../../stores";
import { BROWSER_REQUEST_CLOSE_TAB_EVENT, BrowserCloseConfirm } from "../browser-close-confirm";
import type { PermissionPrompt, ContextMenuState, WebInputState } from "./browser-overlays-part-1";

export function BrowserOverlays({
  activeTabId,
}: Readonly<{ activeTabId: string | null }>) {
  const [permissions, setPermissions] = useState<PermissionPrompt[]>([]);
  const permission = permissions[0];
  const permissionAnswers = useRef<Array<{ requestId: string; granted: boolean }>>([]);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [webInput, setWebInput] = useState<WebInputState | null>(null);
  const webInputRef = useRef<HTMLInputElement>(null);

  const [closeTabId, setCloseTabId] = useState<string | null>(null);

  const hasOverlay = Boolean(
    permission || contextMenu || webInput || closeTabId
  );
  useBrowserOverlayGuard(hasOverlay, "bp-browser-overlays");

  useEffect(() => {
    const browserApi = window.electron?.browser;
    if (!browserApi) return;

    const unsubPerm = browserApi.onPermissionRequest?.((req) => {
      void browserApi.focusHostWindow?.();
      setPermissions((pending) => [...pending, req]);
    });
    const unsubMenu = browserApi.onContextMenu?.((menu) => {
      void browserApi.focusHostWindow?.();
      setContextMenu(menu);
    });
    const unsubEdit = browserApi.onEditableFocus?.((payload) => {
      if (!activeTabId || payload.tabId !== activeTabId) return;
      void (async () => {
        try {
          await browserApi.focusHostWindow?.();
        } catch {
          // ignore
        }
        setWebInput({ tabId: payload.tabId, value: payload.value ?? "" });
      })();
    });

    return () => {
      unsubPerm?.();
      unsubMenu?.();
      unsubEdit?.();
    };
  }, [activeTabId]);

  useEffect(() => {
    const onRequest = (event: Event) => {
      const tabId = (event as CustomEvent<{ tabId?: string }>).detail?.tabId;
      if (!tabId) return;
      void window.electron?.browser?.focusHostWindow?.();
      setCloseTabId(tabId);
    };
    globalThis.window.addEventListener(
      BROWSER_REQUEST_CLOSE_TAB_EVENT,
      onRequest
    );
    return () =>
      globalThis.window.removeEventListener(
        BROWSER_REQUEST_CLOSE_TAB_EVENT,
        onRequest
      );
  }, []);

  useEffect(() => {
    if (hasOverlay || permissionAnswers.current.length === 0) return;
    const answers = permissionAnswers.current.splice(0);
    const browser = window.electron?.browser;
    if (!browser) return;
    void (async () => {
      if (activeTabId) await browser.activateTab(activeTabId);
      for (const { requestId, granted } of answers) {
        await browser.respondPermission(requestId, granted);
      }
    })();
  }, [activeTabId, hasOverlay]);

  const isWebInputOpen = Boolean(webInput);

  const handleCloseAllOverlays = useCallback(() => {
    if (permission) {
      permissionAnswers.current.push({ requestId: permission.requestId, granted: false });
      setPermissions((pending) => pending.slice(1));
    }
    if (contextMenu) {
      setContextMenu(null);
    }
    if (closeTabId) {
      setCloseTabId(null);
    }
    if (webInput) {
      setWebInput(null);
      useVirtualKeyboardStore
        .getState()
        .closeKeyboard?.({ restoreFocus: false });
    }
  }, [closeTabId, contextMenu, permission, webInput]);

  useNavigationScreenActions(
    hasOverlay
      ? {
          press: {
            b: () => {
              handleCloseAllOverlays();
              return true;
            },
          },
        }
      : {}
  );

  useEffect(() => {
    if (!isWebInputOpen) return;
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      if (cancelled || !webInputRef.current) return;
      webInputRef.current.focus();
      useVirtualKeyboardStore.getState().openKeyboard?.(webInputRef.current);
    }, 32);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [isWebInputOpen]);

  if (!hasOverlay) return null;

  const handlePermission = (granted: boolean) => {
    if (!permission) return;
    permissionAnswers.current.push({ requestId: permission.requestId, granted });
    setPermissions((pending) => pending.slice(1));
  };

  const handleContextAction = (
    action: "open-tab" | "copy-link" | "copy-text" | "paste" | "back" | "reload"
  ) => {
    void window.electron?.browser?.executeContextMenuAction?.(action, {
      linkUrl: contextMenu?.linkUrl,
      selectionText: contextMenu?.selectionText,
    });
    setContextMenu(null);
  };

  const handleSubmitWebInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (!webInput) return;
    const text = webInput.value;
    setWebInput(null);
    useVirtualKeyboardStore.getState().closeKeyboard?.({ restoreFocus: false });
    globalThis.setTimeout(() => {
      void window.electron?.browser?.sendInputEvent?.({
        type: "setEditableValue",
        text,
        submit: true,
      } as Parameters<
        NonNullable<typeof window.electron.browser.sendInputEvent>
      >[0]);
    }, 80);
  };

  const overlay = (
    <NavigationLayer
      layerId="bp-browser-overlays-layer"
      initialFocusId={webInput ? undefined : "bp-browser-overlay-primary"}
    >
      <div
        className="bp-browser-overlay-backdrop"
        role="dialog"
        aria-modal="true"
      >
        {permission ? (
          <VerticalFocusGroup
            regionId="bp-browser-permission-region"
            className="bp-browser-overlay-card"
          >
            <h3>Permissão solicitada</h3>
            <p>
              <strong>{permission.origin}</strong> solicita acesso a{" "}
              <code>{permission.permission}</code>.
            </p>
            <div className="bp-browser-overlay-actions">
              <Button
                focusId="bp-browser-overlay-primary"
                variant="primary"
                onClick={() => handlePermission(true)}
              >
                Permitir
              </Button>
              <Button
                focusId="bp-browser-overlay-deny"
                variant="secondary"
                onClick={() => handlePermission(false)}
              >
                Negar
              </Button>
            </div>
          </VerticalFocusGroup>
        ) : null}

        {closeTabId ? (
          <BrowserCloseConfirm
            onCancel={() => setCloseTabId(null)}
            onConfirm={() => {
              void window.electron?.browser?.closeTab(closeTabId);
              setCloseTabId(null);
            }}
          />
        ) : null}

        {contextMenu ? (
          <VerticalFocusGroup
            regionId="bp-browser-context-region"
            className="bp-browser-overlay-card"
          >
            <h3>Ações da página</h3>
            <div className="bp-browser-overlay-list">
              {contextMenu.linkUrl ? (
                <>
                  <Button
                    focusId="bp-browser-overlay-primary"
                    variant="primary"
                    onClick={() => handleContextAction("open-tab")}
                  >
                    Abrir link em nova aba
                  </Button>
                  <Button
                    focusId="bp-browser-ctx-copy-link"
                    variant="secondary"
                    onClick={() => handleContextAction("copy-link")}
                  >
                    Copiar link
                  </Button>
                </>
              ) : null}
              {contextMenu.selectionText ? (
                <Button
                  focusId={
                    contextMenu.linkUrl
                      ? "bp-browser-ctx-copy-text"
                      : "bp-browser-overlay-primary"
                  }
                  variant="secondary"
                  onClick={() => handleContextAction("copy-text")}
                >
                  Copiar texto selecionado
                </Button>
              ) : null}
              {contextMenu.isEditable ? (
                <Button
                  focusId="bp-browser-ctx-paste"
                  variant="secondary"
                  onClick={() => handleContextAction("paste")}
                >
                  Colar
                </Button>
              ) : null}
              <Button
                focusId={
                  !contextMenu.linkUrl && !contextMenu.selectionText
                    ? "bp-browser-overlay-primary"
                    : "bp-browser-ctx-back"
                }
                variant="secondary"
                onClick={() => handleContextAction("back")}
              >
                Voltar
              </Button>
              <Button
                focusId="bp-browser-ctx-reload"
                variant="secondary"
                onClick={() => handleContextAction("reload")}
              >
                Recarregar
              </Button>
              <Button
                focusId="bp-browser-ctx-close"
                variant="secondary"
                onClick={() => setContextMenu(null)}
              >
                Fechar
              </Button>
            </div>
          </VerticalFocusGroup>
        ) : null}

        {webInput ? (
          <form
            onSubmit={handleSubmitWebInput}
            data-virtual-keyboard-enter="submit"
            className="bp-browser-overlay-card"
          >
            <h3>Digitar no campo da página</h3>
            <input
              ref={webInputRef}
              type="text"
              value={webInput.value}
              onChange={(e) =>
                setWebInput({ ...webInput, value: e.target.value })
              }
              className="bp-browser-overlay-input"
              placeholder="Digite o texto..."
            />
            <HorizontalFocusGroup
              regionId="bp-browser-web-input-actions"
              className="bp-browser-overlay-actions"
            >
              <Button
                focusId="bp-browser-overlay-primary"
                variant="primary"
                type="submit"
              >
                Enviar para página
              </Button>
              <Button
                focusId="bp-browser-overlay-cancel-input"
                variant="secondary"
                type="button"
                onClick={() => {
                  setWebInput(null);
                  useVirtualKeyboardStore
                    .getState()
                    .closeKeyboard?.({ restoreFocus: false });
                }}
              >
                Cancelar
              </Button>
            </HorizontalFocusGroup>
          </form>
        ) : null}
      </div>
    </NavigationLayer>
  );

  return (
    <FocusRegionContext.Provider value={null}>
      {overlay}
    </FocusRegionContext.Provider>
  );
}
