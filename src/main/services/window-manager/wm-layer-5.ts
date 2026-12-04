import { isStaging } from "@main/constants";
import icon from "@resources/icon.png?asset";
import type { ChatWindowState, SocialWindowsBounds, SocialWindowsSession, UserFriend } from "@types";
import { BrowserWindow, app } from "electron";
import { getTopSocialWindow, orderChatFriends } from "../social-windows-restore-plan";
import { WindowManagerLayer4 } from "./wm-layer-4";
import { EMPTY_CHAT_WINDOW_STATE, CHAT_WINDOW_MIN_SIZE } from "./wm-shared";

export class WindowManagerLayer5 extends WindowManagerLayer4 {
  public static openChatWindow(
    friend: UserFriend,
    {
      activate = true,
      isBackground = !activate,
      flash = !activate,
      deferShow = false,
    } = {}
  ): Promise<void> {
    this.pendingChatFriends.push({ friend, isBackground });

    if (this.chatWindow && !this.chatWindow.isDestroyed()) {
      if (activate) {
        this.showDeferredSocialWindow("chat");
        if (this.chatWindow.isMinimized()) {
          this.chatWindow.restore();
        }
        this.chatWindow.focus();
      }
      this.chatWindow.webContents.send("on-chat-friends-pending");
      return Promise.resolve();
    }

    const chatWindow = new BrowserWindow({
      width: 560,
      height: 560,
      ...this.getSavedSocialWindowBounds("chat", CHAT_WINDOW_MIN_SIZE),
      minWidth: CHAT_WINDOW_MIN_SIZE.width,
      minHeight: CHAT_WINDOW_MIN_SIZE.height,
      maximizable: false,
      fullscreenable: false,
      transparent: true,
      backgroundColor: "#00000000",
      frame: this.hasNativeWindowDecorations,
      icon,
      webPreferences: this.getDecoratedWindowWebPreferences(),
      show: false,
    });
    this.chatWindow = chatWindow;

    if (process.platform !== "darwin") {
      this.chatWindow.removeMenu();
    }

    // Message links open in the browser after the renderer's prompt; nothing
    // may load a site in this window or pop one up from it.
    this.chatWindow.webContents.setWindowOpenHandler(() => ({
      action: "deny",
    }));
    this.chatWindow.webContents.on("will-navigate", (event) => {
      event.preventDefault();
    });

    void this.loadWindowURL(this.chatWindow, "chat-window");

    const show = () => {
      if (chatWindow.isDestroyed()) return;

      if (activate) {
        chatWindow.show();
      } else {
        chatWindow.showInactive();
        if (flash) chatWindow.flashFrame(true);
      }
      if (!app.isPackaged || isStaging) {
        // Detached: docked devtools would squeeze the small window. Opening
        // them focuses the window even with activate false, so a window
        // opened in the background waits until the user focuses it.
        const openDevTools = () =>
          this.chatWindow?.webContents.openDevTools({
            mode: "detach",
            activate,
          });

        if (activate) openDevTools();
        else this.chatWindow?.once("focus", openDevTools);
      }
    };

    const showable = new Promise<void>((resolve) => {
      chatWindow.once("ready-to-show", () => {
        if (deferShow) this.deferredSocialWindowShows.set("chat", show);
        else show();
        resolve();
      });
      chatWindow.once("closed", () => resolve());
    });

    this.chatWindow.on("focus", () => {
      this.chatWindow?.flashFrame(false);
      this.lastFocusedSocialWindow = "chat";
    });

    this.chatWindow.on("close", () => {
      this.rememberSocialWindowBounds("chat", chatWindow);
    });

    this.chatWindow.on("closed", () => {
      if (this.chatWindow !== chatWindow) return;

      this.chatWindow = null;
      this.pendingChatFriends = [];
      this.chatWindowState = EMPTY_CHAT_WINDOW_STATE;
      this.deferredSocialWindowShows.delete("chat");
    });

    return showable;
  }

  public static isChatWindowFocused() {
    const chatWindow = this.chatWindow;
    return Boolean(
      chatWindow &&
        !chatWindow.isDestroyed() &&
        chatWindow.isVisible() &&
        !chatWindow.isMinimized() &&
        chatWindow.isFocused()
    );
  }

  public static showIncomingChatMessage(friend: UserFriend) {
    const chatWindow = this.chatWindow;

    if (!chatWindow || chatWindow.isDestroyed()) {
      // A window popping up over Big Picture would cover its fullscreen UI.
      if (this.mainWindow && !this.mainWindow.isDestroyed()) return;

      void this.openChatWindow(friend, { activate: false });
      return;
    }

    if (!this.chatWindowState.openFriendIds.includes(friend.id)) {
      this.pendingChatFriends.push({ friend, isBackground: true });
      chatWindow.webContents.send("on-chat-friends-pending");
    }

    // A window still loading gets focus or a flash once shown (see
    // openChatWindow).
    if (chatWindow.isVisible() && !this.isChatWindowFocused()) {
      chatWindow.flashFrame(true);
    }
  }

  public static setChatWindowState(state: ChatWindowState) {
    this.chatWindowState = state;
  }

  public static getSocialWindowsSession(): SocialWindowsSession {
    const isChatWindowOpen = Boolean(
      this.chatWindow && !this.chatWindow.isDestroyed()
    );
    const isFriendsWindowOpen = Boolean(
      this.friendsWindow && !this.friendsWindow.isDestroyed()
    );

    return {
      friendsWindowOpen: isFriendsWindowOpen,
      // The sidebar reloads the rest from the API; with nothing selected, any
      // remaining conversation still brings the window back.
      chatFriends: isChatWindowOpen
        ? orderChatFriends(
            [
              this.chatWindowState.activeFriendId ??
                this.chatWindowState.openFriendIds[0],
            ].filter((friendId): friendId is string => Boolean(friendId)),
            this.chatWindowState.openFriends ?? []
          )
        : [],
      activeChatFriendId: isChatWindowOpen
        ? this.chatWindowState.activeFriendId
        : null,
      topWindow: getTopSocialWindow(
        isFriendsWindowOpen,
        isChatWindowOpen,
        this.lastFocusedSocialWindow
      ),
    };
  }

  public static waitForMainWindowShown() {
    if (this.mainWindowShownResult !== null) {
      return Promise.resolve(this.mainWindowShownResult);
    }

    return new Promise<boolean>((resolve) => {
      this.mainWindowShownListeners.push(resolve);
    });
  }

  public static setSocialWindowsBounds(bounds: SocialWindowsBounds | null) {
    this.socialWindowsBounds = bounds ?? {};
  }

  public static async saveOpenSocialWindowsBounds() {
    if (!this.friendsWindow && !this.chatWindow) return;

    this.captureSocialWindowBounds("friends", this.friendsWindow);
    this.captureSocialWindowBounds("chat", this.chatWindow);
    await this.persistSocialWindowsBounds();
  }

  public static discardDeferredSocialWindows() {
    if (this.deferredSocialWindowShows.has("friends")) {
      this.closeFriendsWindow();
    }
    if (
      this.deferredSocialWindowShows.has("chat") &&
      this.chatWindow &&
      !this.chatWindow.isDestroyed()
    ) {
      this.chatWindow.close();
    }
    this.deferredSocialWindowShows.clear();
  }

  public static isBigPictureOpen() {
    return Boolean(this.mainWindow && !this.mainWindow.isDestroyed());
  }

  public static restoreChatWindow(
    friends: UserFriend[],
    activeFriendId: string | null,
    { deferShow = false } = {}
  ) {
    const activeFriend =
      friends.find((friend) => friend.id === activeFriendId) ?? friends[0];
    if (!activeFriend) return Promise.resolve();

    for (const friend of friends) {
      this.pendingChatFriends.push({ friend, isBackground: false });
    }

    return this.openChatWindow(activeFriend, { deferShow });
  }
}
