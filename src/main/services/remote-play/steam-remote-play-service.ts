import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
  SendRemotePlayInviteParams,
  SendRemotePlayInviteResult,
} from "@types";

const execFileAsync = promisify(execFile);

export const parseSteamRemotePlayInvite = (value: string): string | null => {
  try {
    const url = new URL(value.trim());
    if (
      url.origin === "https://s.team" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/together\/invite\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)
    ) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
};

const sendSteamMessage = async (steamId: string, message: string) => {
  const { SteamSocialService } = await import("../social/steam-social-service");
  await SteamSocialService.sendMessage(steamId, message);
};

export class SteamRemotePlayService {
  public static async isSteamRunning(): Promise<boolean> {
    try {
      if (process.platform === "win32") {
        const { stdout } = await execFileAsync("tasklist", [
          "/FI",
          "IMAGENAME eq steam.exe",
        ]);
        return stdout.toLowerCase().includes("steam.exe");
      }

      if (process.platform === "darwin") {
        const { stdout } = await execFileAsync("pgrep", ["-x", "steam"]).catch(
          () => ({ stdout: "" })
        );
        if (stdout.trim().length > 0) return true;

        // Fallback check for macOS Steam process
        const { stdout: psOut } = await execFileAsync("ps", ["-A"]).catch(
          () => ({ stdout: "" })
        );
        return /Steam\.app\/Contents\/MacOS\/steam_osx/i.test(psOut);
      }

      // Linux
      const { stdout } = await execFileAsync("pgrep", ["-x", "steam"]).catch(
        () => ({ stdout: "" })
      );
      return stdout.trim().length > 0;
    } catch {
      return false;
    }
  }

  public static async sendRemotePlayInvite(
    { friendSteamId64, inviteUrl }: SendRemotePlayInviteParams,
    sendMessage = sendSteamMessage
  ): Promise<SendRemotePlayInviteResult> {
    const url = parseSteamRemotePlayInvite(inviteUrl);
    const failed = { success: false, messageSent: false } as const;
    if (!url || !/^\d{17}$/.test(friendSteamId64)) {
      return { ...failed, error: "invalid_invite" };
    }

    try {
      await sendMessage(friendSteamId64, url);
      return { success: true, messageSent: true };
    } catch {
      return { ...failed, error: "send_failed" };
    }
  }
}
