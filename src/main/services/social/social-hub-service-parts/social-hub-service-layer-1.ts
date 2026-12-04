import type { ChatConversationsPage, ChatMessageDto, ChatMessagesPage, ChatUnreadState, FriendsSnapshot, UserFriend, UserPresenceStatus } from "@types";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { LocalNotificationManager } from "@main/services/notifications/local-notifications";
import { SteamStoreService } from "@main/services/stores/steam-store-service";
import { EpicStoreService } from "@main/services/stores/epic-store-service";
import { StoreAccountStorage } from "@main/services/stores/store-account-storage";
import { SteamSocialService } from "../steam-social-service";
import { EpicSocialService } from "../epic-social-service";
import { SocialChatStore } from "../social-chat-store";

export class SocialHubServiceImplLayer1 {
  protected initialized = false;

  protected initPromise: Promise<void> | null = null;

  protected readonly storage = new StoreAccountStorage();

  public getUserStatus(): UserPresenceStatus {
    return this.storage.getSocialUserPresence();
  }

  public hasConnectedAccount(): boolean {
    return (
      SteamStoreService.getAccount().connected ||
      EpicStoreService.getAccount().connected
    );
  }

  protected broadcastFriends() {
    WindowManager.sendToAppWindows("on-friends-updated");
  }

  protected broadcastPresence(friend: UserFriend) {
    WindowManager.sendToAppWindows("on-friend-presence", {
      friendId: friend.id,
      isOnline: Boolean(friend.isOnline),
    });
    WindowManager.sendToAppWindows("on-friends-updated");
  }

  protected async broadcastUnread(): Promise<ChatUnreadState> {
    const state = await SocialChatStore.getUnreadState();
    WindowManager.sendToAppWindows("on-chat-unread-updated", state);
    return state;
  }

  protected async handleIncoming(friend: UserFriend, message: ChatMessageDto) {
    WindowManager.sendToAppWindows("on-chat-message", {
      friendId: friend.id,
      message,
    });
    WindowManager.sendToAppWindows("on-chat-message-sound");
    await this.broadcastUnread();
    WindowManager.showIncomingChatMessage(friend);
  }

  protected async handleIncomingInvite(
    friend: UserFriend,
    message: ChatMessageDto
  ) {
    if (!message.invite) return;
    WindowManager.sendToAppWindows("on-social-game-invite", {
      friend,
      invite: message.invite,
      message,
    });
    await LocalNotificationManager.createNotification(
      "UPDATE_AVAILABLE",
      `Convite de ${friend.displayName}`,
      `${friend.displayName} chamou você para jogar ${message.invite.gameTitle}.`
    ).catch(() => {});
  }

  protected wireEvents() {
    SteamSocialService.setEventHandlers({
      onFriendsChanged: () => this.broadcastFriends(),
      onPresenceUpdate: (friend) => this.broadcastPresence(friend),
      onIncomingMessage: (friend, msg) => this.handleIncoming(friend, msg),
      onTyping: (friendId) => {
        WindowManager.sendToAppWindows("on-chat-typing", { friendId });
      },
      onIncomingInvite: (friend, msg) => this.handleIncomingInvite(friend, msg),
    });

    EpicSocialService.setEventHandlers({
      onFriendsChanged: () => this.broadcastFriends(),
      onPresenceUpdate: (friend) => this.broadcastPresence(friend),
      onIncomingMessage: (friend, msg) => this.handleIncoming(friend, msg),
      onIncomingInvite: (friend, msg) => this.handleIncomingInvite(friend, msg),
    });
  }

  public initialize(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (!this.initialized) {
        this.initialized = true;
        this.wireEvents();
      }

      const currentStatus = this.getUserStatus();
      const tasks: Promise<unknown>[] = [];
      if (SteamStoreService.getAccount().connected) {
        tasks.push(
          SteamSocialService.connect(currentStatus).catch((err) => {
            logger.warn("[SocialHub] Steam auto-connect failed", err);
          })
        );
      }
      if (EpicStoreService.getAccount().connected) {
        tasks.push(
          EpicSocialService.connect(currentStatus).catch((err) => {
            logger.warn("[SocialHub] Epic auto-connect failed", err);
          })
        );
      }

      await Promise.allSettled(tasks);
      this.broadcastUnread().catch(() => {});
    })();

    return this.initPromise;
  }

  public async shutdown(): Promise<void> {
    await Promise.allSettled([
      SteamSocialService.disconnect(),
      EpicSocialService.disconnect(),
    ]);
  }

  public async getSnapshot(): Promise<FriendsSnapshot> {
    await this.initialize();
    const friends = [
      ...SteamSocialService.getFriends(),
      ...EpicSocialService.getFriends(),
    ];
    const onlineFriends = friends.filter((f) => Boolean(f.isOnline)).length;
    const friendRequests = [
      ...SteamSocialService.getFriendRequests(),
      ...EpicSocialService.getFriendRequests(),
    ];

    return {
      friends,
      onlineFriends,
      friendRequests,
    };
  }

  public async getConversations(): Promise<ChatConversationsPage> {
    await this.initialize();
    const friends = [
      ...SteamSocialService.getFriends(),
      ...EpicSocialService.getFriends(),
    ];
    const byId = new Map(friends.map((f) => [f.id, f]));
    return SocialChatStore.getConversations(byId);
  }

  public async getMessages(
    friendId: string,
    params: { before?: number; take?: number } = {}
  ): Promise<ChatMessagesPage> {
    await this.initialize();

    if (friendId.startsWith("steam:") && !params.before) {
      const steamId64 = friendId.slice("steam:".length);
      await SteamSocialService.syncFriendHistory(steamId64).catch(() => {});
    }

    const { messages, hasMore } = await SocialChatStore.getMessages(
      friendId,
      params
    );
    const convs = await SocialChatStore.getConversations();
    const unread =
      convs.conversations.find((c) => c.friendId === friendId)?.unreadCount ??
      0;

    return {
      messages,
      pendingMessages: [],
      hasMore,
      unreadCount: unread,
      lastReadSeq: messages.at(-1)?.seq ?? 0,
      canSend: true,
    };
  }

  public async sendMessage(
    friendId: string,
    body: string
  ): Promise<ChatMessageDto> {
    await this.initialize();
    if (friendId.startsWith("steam:")) {
      const msg = await SteamSocialService.sendMessage(
        friendId.slice("steam:".length),
        body
      );
      WindowManager.sendToAppWindows("on-chat-message", {
        friendId,
        message: msg,
      });
      await this.broadcastUnread();
      return msg;
    }
    if (friendId.startsWith("epic:")) {
      const msg = await EpicSocialService.sendMessage(
        friendId.slice("epic:".length),
        body
      );
      WindowManager.sendToAppWindows("on-chat-message", {
        friendId,
        message: msg,
      });
      await this.broadcastUnread();
      return msg;
    }
    throw new Error("Provedor social desconhecido para este amigo.");
  }

  public async sendTyping(friendId: string): Promise<void> {
    if (friendId.startsWith("steam:")) {
      await SteamSocialService.sendTyping(friendId.slice("steam:".length));
    }
  }

  public async markRead(friendId: string): Promise<ChatUnreadState> {
    const state = await SocialChatStore.markRead(friendId);
    WindowManager.sendToAppWindows("on-chat-unread-updated", state);
    return state;
  }

  public getUnreadState(): Promise<ChatUnreadState> {
    return SocialChatStore.getUnreadState();
  }
}
