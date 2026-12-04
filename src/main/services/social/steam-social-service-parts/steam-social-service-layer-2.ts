import SteamUser from "steam-user";
import type { FriendRequest } from "@types";
import { SteamSocialServiceImplLayer1 } from "./steam-social-service-layer-1";

export class SteamSocialServiceImplLayer2 extends SteamSocialServiceImplLayer1 {
  protected rebuildFriendLists() {
    if (!this.client?.myFriends) return;

    const friendIds: string[] = [];
    const reqIds: string[] = [];
    const nextRequests: FriendRequest[] = [];
    const keptIds = new Set<string>();

    for (const [sid, rel] of Object.entries(this.client.myFriends)) {
      if (rel === SteamUser.EFriendRelationship.Friend) {
        keptIds.add(`steam:${sid}`);
        friendIds.push(sid);
        const persona = this.client.users?.[sid];
        this.personaToFriend(sid, persona);
      } else if (
        rel === SteamUser.EFriendRelationship.RequestRecipient ||
        rel === SteamUser.EFriendRelationship.RequestInitiator
      ) {
        reqIds.push(sid);
        const persona = this.client.users?.[sid];
        nextRequests.push({
          id: `steam:${sid}`,
          provider: "steam",
          externalId: sid,
          displayName: persona?.player_name || sid,
          profileImageUrl: persona?.avatar_url_medium ?? null,
          type:
            rel === SteamUser.EFriendRelationship.RequestRecipient
              ? "RECEIVED"
              : "SENT",
        });
      }
    }

    for (const existingId of this.friendsMap.keys()) {
      if (!keptIds.has(existingId)) {
        this.friendsMap.delete(existingId);
      }
    }

    this.pendingRequests.splice(
      0,
      this.pendingRequests.length,
      ...nextRequests
    );
    this.listeners?.onFriendsChanged();

    const toFetch = [...friendIds, ...reqIds].slice(0, 250);
    if (toFetch.length > 0 && this.loggedOn) {
      this.client
        .getPersonas(toFetch)
        .then(({ personas }) => {
          for (const [sid, p] of Object.entries(personas)) {
            if (keptIds.has(`steam:${sid}`)) {
              this.personaToFriend(sid, p);
            } else {
              const req = this.pendingRequests.find(
                (r) => r.externalId === sid
              );
              if (req) {
                req.displayName = p.player_name || sid;
                req.profileImageUrl = p.avatar_url_medium ?? null;
              }
            }
          }
          this.listeners?.onFriendsChanged();
        })
        .catch(() => {});
    }
  }

  public async disconnect(): Promise<void> {
    this.loggedOn = false;
    this.connectingPromise = null;
    if (this.client) {
      try {
        this.client.logOff();
        this.client.removeAllListeners();
      } catch {
        // ignore
      }
      this.client = null;
    }
    this.friendsMap.clear();
    this.pendingRequests.splice(0, this.pendingRequests.length);
  }
}
