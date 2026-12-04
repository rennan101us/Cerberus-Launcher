import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import type { ChatMessageDto, UserFriend, UserPresenceStatus } from "@types";
import { logger } from "@main/services/logger";
import { EpicStoreService } from "@main/services/stores/epic-store-service";
import { escapeXml } from "../epic-xmpp-parser";
import { SocialChatStore } from "../social-chat-store";
import { EpicSocialServiceImplLayer1 } from "./epic-social-service-layer-1";
import { EPIC_XMPP_WS_URL, EPIC_XMPP_DOMAIN } from "./epic-social-service-shared";

export class EpicSocialServiceImplLayer2 extends EpicSocialServiceImplLayer1 {
  protected async handleXmppChunk(
    chunk: string,
    accountId: string,
    accessToken: string
  ) {
    this.streamBuffer += chunk;
    const buf = this.streamBuffer;

    if (this.xmppStep === "init" && buf.includes("<stream:features")) {
      this.streamBuffer = "";
      this.xmppStep = "sasl";
      const sasl = Buffer.from(
        `\0${accountId}\0${accessToken}`,
        "utf8"
      ).toString("base64");
      this.ws?.send(
        `<auth xmlns="urn:ietf:params:xml:ns:xmpp-sasl" mechanism="PLAIN">${sasl}</auth>`
      );
      return;
    }

    if (this.xmppStep === "sasl" && buf.includes("<success")) {
      this.streamBuffer = "";
      this.xmppStep = "bind";
      this.ws?.send(
        `<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" to="${EPIC_XMPP_DOMAIN}" version="1.0"/>`
      );
      return;
    }

    if (this.xmppStep === "bind" && buf.includes("<stream:features")) {
      this.streamBuffer = "";
      this.xmppStep = "session";
      const resource = `V2:Launcher:WIN::${randomUUID()}`;
      this.ws?.send(
        `<iq type="set" id="_bind_auth_2" xmlns="jabber:client"><bind xmlns="urn:ietf:params:xml:ns:xmpp-bind"><resource>${resource}</resource></bind></iq>`
      );
      return;
    }

    if (
      this.xmppStep === "session" &&
      buf.includes('id="_bind_auth_2"') &&
      buf.includes('type="result"')
    ) {
      this.streamBuffer = "";
      this.ws?.send(
        `<iq type="set" id="_session_auth_2" xmlns="jabber:client"><session xmlns="urn:ietf:params:xml:ns:xmpp-session"/></iq>`
      );
      return;
    }

    if (
      this.xmppStep === "session" &&
      buf.includes('id="_session_auth_2"') &&
      buf.includes('type="result"')
    ) {
      this.streamBuffer = "";
      this.xmppStep = "ready";
      this.xmppReady = true;
      this.applyPresenceState(this.savedStatus);
      this.stopKeepAlive();
      this.keepAliveTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(" ");
        }
      }, 45_000);
      this.listeners?.onFriendsChanged();
      return;
    }

    if (this.xmppStep !== "ready") return;

    // Extract complete <presence ...>...</presence>, <presence .../>, <message ...>...</message> stanzas
    const stanzaRe = /<(presence|message)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/gi;
    let lastEnd = 0;
    let match: RegExpExecArray | null;
    while ((match = stanzaRe.exec(this.streamBuffer)) !== null) {
      lastEnd = stanzaRe.lastIndex;
      const stanza = match[0];
      if (match[1].toLowerCase() === "presence") {
        this.handlePresenceStanza(stanza);
      } else {
        await this.handleMessageStanza(stanza);
      }
    }
    if (lastEnd > 0) {
      this.streamBuffer = this.streamBuffer.slice(lastEnd);
    } else if (this.streamBuffer.length > 256_000) {
      this.streamBuffer = "";
    }
  }

  protected scheduleReconnect() {
    if (this.reconnectTimer || this.disposed) return;
    const delay = Math.min(
      60_000,
      2_000 * 2 ** Math.min(this.reconnectAttempts, 5)
    );
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.disposed) return;
      const token = await EpicStoreService.getValidAccessToken().catch(
        () => null
      );
      if (token) {
        this.connectXmpp(token.accountId, token.accessToken);
      }
    }, delay);
  }

  protected connectXmpp(accountId: string, accessToken: string) {
    if (this.disposed || this.xmppConnecting) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;

    this.xmppConnecting = true;
    this.xmppReady = false;
    this.xmppStep = "init";
    this.streamBuffer = "";

    const ws = new WebSocket(EPIC_XMPP_WS_URL, "xmpp");
    this.ws = ws;

    ws.on("open", () => {
      this.xmppConnecting = false;
      this.reconnectAttempts = 0;
      ws.send(
        `<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" to="${EPIC_XMPP_DOMAIN}" version="1.0"/>`
      );
    });

    ws.on("message", (data) => {
      const text = typeof data === "string" ? data : data.toString("utf8");
      void this.handleXmppChunk(text, accountId, accessToken);
    });

    ws.on("close", () => {
      this.xmppConnecting = false;
      this.xmppReady = false;
      this.stopKeepAlive();
      if (!this.disposed && EpicStoreService.getAccount().connected) {
        this.scheduleReconnect();
      }
    });

    ws.on("error", (err) => {
      this.xmppConnecting = false;
      logger.warn("[EpicSocial] XMPP WebSocket warning", err.message);
    });
  }

  public async connect(initialStatus?: UserPresenceStatus): Promise<boolean> {
    if (initialStatus) this.savedStatus = initialStatus;
    this.disposed = false;
    const token = await EpicStoreService.getValidAccessToken();
    if (!token) return false;
    this.accountId = token.accountId;

    await this.refreshFriends().catch((err) => {
      logger.warn("[EpicSocial] Failed initial friends refresh", err);
    });

    this.connectXmpp(token.accountId, token.accessToken);
    return true;
  }

  public async disconnect(): Promise<void> {
    this.disposed = true;
    this.xmppReady = false;
    this.xmppConnecting = false;
    this.stopKeepAlive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.friendsMap.clear();
    this.pendingRequests.splice(0, this.pendingRequests.length);
  }

  public async sendMessage(
    targetAccountId: string,
    body: string
  ): Promise<ChatMessageDto> {
    if (!this.isXmppConnected() || !this.ws) {
      throw new Error(
        "Conexão XMPP da Epic ainda não está pronta. Aguarde alguns segundos ou reconecte sua conta Epic."
      );
    }

    const toJid = `${targetAccountId}@${EPIC_XMPP_DOMAIN}`;
    this.ws.send(
      `<message to="${escapeXml(toJid)}" type="chat" id="${randomUUID()}"><body>${escapeXml(body)}</body></message>`
    );

    const id = `epic:${targetAccountId}`;
    const friend: UserFriend = this.friendsMap.get(id) ?? {
      id,
      provider: "epic",
      externalId: targetAccountId,
      displayName: targetAccountId,
      profileImageUrl: null,
      currentGame: null,
    };

    return SocialChatStore.appendMessage({
      friend,
      senderId: `epic:${this.accountId ?? "self"}`,
      body,
      clientNonce: `epic-self-${randomUUID()}`,
      incrementUnread: false,
    });
  }
}
