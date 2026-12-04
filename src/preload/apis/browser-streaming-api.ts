import { ipcRenderer } from "electron";

export const browserStreamingApi = {
  browser: {
    isMainWindowFocused: () =>
      ipcRenderer.invoke("browser:isMainWindowFocused"),
    finishSplash: () => ipcRenderer.invoke("browser:finishSplash"),
    focusHostWindow: () => ipcRenderer.invoke("browser:focusHostWindow"),
    onMainWindowFocusChanged: (cb: (focused: boolean) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, focused: boolean) =>
        cb(focused);
      ipcRenderer.on("on-main-window-focus-changed", listener);
      return () =>
        ipcRenderer.removeListener("on-main-window-focus-changed", listener);
    },
    getState: () => ipcRenderer.invoke("browser:getState"),
    openTab: (url: string) => ipcRenderer.invoke("browser:openTab", url),
    closeTab: (tabId: string) => ipcRenderer.invoke("browser:closeTab", tabId),
    activateTab: (tabId: string | null, focusPage?: boolean) =>
      ipcRenderer.invoke("browser:activateTab", tabId, focusPage),
    navigate: (
      tabId: string,
      action: "back" | "forward" | "reload" | "stop" | "url",
      url?: string
    ) => ipcRenderer.invoke("browser:navigate", tabId, action, url),
    setBounds: (bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
    }) => ipcRenderer.invoke("browser:setBounds", bounds),
    setOverlayHidden: (hidden: boolean) =>
      ipcRenderer.invoke("browser:setOverlayHidden", hidden),
    sendInputEvent: (payload: Record<string, unknown>) =>
      ipcRenderer.invoke("browser:sendInputEvent", payload),
    toggleAdblock: (tabId: string) =>
      ipcRenderer.invoke("browser:toggleAdblock", tabId),
    openInSystemBrowser: (url: string) =>
      ipcRenderer.invoke("browser:openInSystemBrowser", url),
    respondPermission: (requestId: string, granted: boolean) =>
      ipcRenderer.invoke("browser:respondPermission", requestId, granted),
    respondDialog: (requestId: string, confirmed: boolean, value?: string) =>
      ipcRenderer.invoke("browser:respondDialog", requestId, confirmed, value),
    executeContextMenuAction: (
      action: "open-tab" | "copy-link" | "copy-text" | "paste" | "back" | "reload",
      payload?: { linkUrl?: string; selectionText?: string }
    ) =>
      ipcRenderer.invoke("browser:executeContextMenuAction", action, payload),
    onTabsUpdated: (cb: (state: unknown) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: unknown) =>
        cb(state);
      ipcRenderer.on("on-browser-tabs-updated", listener);
      return () =>
        ipcRenderer.removeListener("on-browser-tabs-updated", listener);
    },
    onEditableFocus: (
      cb: (payload: { tabId: string; value?: string; tagName?: string }) => void
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { tabId: string; value?: string; tagName?: string }
      ) => cb(payload);
      ipcRenderer.on("on-browser-editable-focus", listener);
      return () =>
        ipcRenderer.removeListener("on-browser-editable-focus", listener);
    },
    onPermissionRequest: (
      cb: (payload: {
        requestId: string;
        permission: string;
        origin: string;
      }) => void
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { requestId: string; permission: string; origin: string }
      ) => cb(payload);
      ipcRenderer.on("on-browser-permission-request", listener);
      return () =>
        ipcRenderer.removeListener("on-browser-permission-request", listener);
    },
    onDialogRequest: (
      cb: (payload: {
        requestId: string;
        kind: "alert" | "confirm" | "prompt";
        message: string;
        defaultValue?: string;
      }) => void
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: {
          requestId: string;
          kind: "alert" | "confirm" | "prompt";
          message: string;
          defaultValue?: string;
        }
      ) => cb(payload);
      ipcRenderer.on("on-browser-dialog-request", listener);
      return () =>
        ipcRenderer.removeListener("on-browser-dialog-request", listener);
    },
    onContextMenu: (
      cb: (payload: {
        x: number;
        y: number;
        linkUrl?: string;
        selectionText?: string;
        isEditable?: boolean;
      }) => void
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: {
          x: number;
          y: number;
          linkUrl?: string;
          selectionText?: string;
          isEditable?: boolean;
        }
      ) => cb(payload);
      ipcRenderer.on("on-browser-context-menu", listener);
      return () =>
        ipcRenderer.removeListener("on-browser-context-menu", listener);
    },
  },
  cloudEmbeddedGetState: () => ipcRenderer.invoke("cloudEmbeddedGetState"),
  cloudEmbeddedSetBounds: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => ipcRenderer.invoke("cloudEmbeddedSetBounds", bounds),
  cloudEmbeddedSetVisible: (visible: boolean) =>
    ipcRenderer.invoke("cloudEmbeddedSetVisible", visible),
  cloudEmbeddedToggleMute: () => ipcRenderer.invoke("cloudEmbeddedToggleMute"),
  cloudEmbeddedToggleFullscreen: () =>
    ipcRenderer.invoke("cloudEmbeddedToggleFullscreen"),
  cloudEmbeddedReload: () => ipcRenderer.invoke("cloudEmbeddedReload"),
  cloudEmbeddedClose: () => ipcRenderer.invoke("cloudEmbeddedClose"),
};
