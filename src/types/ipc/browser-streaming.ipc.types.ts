export interface BrowserStreamingElectronApi {
  browser: {
      isMainWindowFocused: () => Promise<boolean>;
      finishSplash: () => Promise<void>;
      focusHostWindow: () => Promise<void>;
      onMainWindowFocusChanged: (cb: (focused: boolean) => void) => () => void;
      getState: () => Promise<{
        tabs: Array<{
          id: string;
          url: string;
          title: string;
          favicon: string | null;
          isLoading: boolean;
          canGoBack: boolean;
          canGoForward: boolean;
          blockedCount: number;
          isCloudGame?: boolean;
          adblockEnabled: boolean;
        }>;
        activeTabId: string | null;
      }>;
      openTab: (url: string) => Promise<string | null>;
      closeTab: (tabId: string) => Promise<void>;
      activateTab: (tabId: string | null, focusPage?: boolean) => Promise<void>;
      navigate: (
        tabId: string,
        action: "back" | "forward" | "reload" | "stop" | "url",
        url?: string
      ) => Promise<void>;
      setBounds: (bounds: {
        x: number;
        y: number;
        width: number;
        height: number;
      }) => Promise<void>;
      setOverlayHidden: (hidden: boolean) => Promise<void>;
      sendInputEvent: (payload: Record<string, unknown>) => Promise<void>;
      toggleAdblock: (tabId: string) => Promise<void>;
      openInSystemBrowser: (url: string) => Promise<void>;
      respondPermission: (requestId: string, granted: boolean) => Promise<void>;
      respondDialog: (
        requestId: string,
        confirmed: boolean,
        value?: string
      ) => Promise<void>;
      executeContextMenuAction: (
        action:
          | "open-tab"
          | "copy-link"
          | "copy-text"
          | "paste"
          | "back"
          | "reload",
        payload?: { linkUrl?: string; selectionText?: string }
      ) => Promise<void>;
      onTabsUpdated: (
        cb: (state: {
          tabs: Array<{
            id: string;
            url: string;
            title: string;
            favicon: string | null;
            isLoading: boolean;
            canGoBack: boolean;
            canGoForward: boolean;
            blockedCount: number;
            isCloudGame?: boolean;
            adblockEnabled: boolean;
          }>;
          activeTabId: string | null;
        }) => void
      ) => () => void;
      onEditableFocus: (
        cb: (payload: {
          tabId: string;
          value?: string;
          tagName?: string;
        }) => void
      ) => () => void;
      onPermissionRequest: (
        cb: (payload: {
          requestId: string;
          permission: string;
          origin: string;
        }) => void
      ) => () => void;
      onDialogRequest: (
        cb: (payload: {
          requestId: string;
          kind: "alert" | "confirm" | "prompt";
          message: string;
          defaultValue?: string;
        }) => void
      ) => () => void;
      onContextMenu: (
        cb: (payload: {
          x: number;
          y: number;
          linkUrl?: string;
          selectionText?: string;
          isEditable?: boolean;
        }) => void
      ) => () => void;
    };
  cloudEmbeddedGetState: () => Promise<
      import("@types").EmbeddedCloudSessionState | null
    >;
  cloudEmbeddedSetBounds: (bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
    }) => Promise<void>;
  cloudEmbeddedSetVisible: (visible: boolean) => Promise<void>;
  cloudEmbeddedToggleMute: () => Promise<boolean>;
  cloudEmbeddedToggleFullscreen: () => Promise<boolean>;
  cloudEmbeddedReload: () => Promise<void>;
  cloudEmbeddedClose: () => Promise<void>;
  openPipVideo: (youtubeId: string, title?: string, startSec?: number) => Promise<boolean>;
  closePipVideo: () => Promise<boolean>;
}
