import { SocialHubServiceImplLayer2 } from "./social-hub-service-parts/social-hub-service-layer-2";

export class SocialHubServiceImpl extends SocialHubServiceImplLayer2 {
  public async startVoiceCall(friendId: string): Promise<boolean> {
    if (friendId.startsWith("steam:") || !friendId.includes(":")) {
      const cleanSteamId = friendId.replace(/^steam:/, "");
      const { shell } = await import("electron");
      await shell.openExternal(`steam://friends/joinchat/${cleanSteamId}`);
      return true;
    }
    return false;
  }
}

export const SocialHubService = new SocialHubServiceImpl();
