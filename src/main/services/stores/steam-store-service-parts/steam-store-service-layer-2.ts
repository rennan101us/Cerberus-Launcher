import { randomUUID } from "node:crypto";
import { EAuthSessionGuardType, EAuthTokenPlatformType, LoginSession } from "steam-session";
import QRCode from "qrcode";
import type { SteamLoginSessionStatus } from "@types";
import { WindowManager } from "@main/services/window-manager";
import { logger } from "@main/services/logger";
import { SteamStoreServiceImplLayer1 } from "./steam-store-service-layer-1";

export class SteamStoreServiceImplLayer2 extends SteamStoreServiceImplLayer1 {
  protected createSession(): { session: LoginSession; sessionId: string } {
    this.cleanupSession();
    const sessionId = randomUUID();
    const session = new LoginSession(EAuthTokenPlatformType.SteamClient);
    session.loginTimeout = 120_000;
    this.activeSession = session;

    session.on("authenticated", async () => {
      const steamId64 = session.steamID?.getSteamID64() ?? "";
      const accountName = session.accountName || "";
      const refreshToken = session.refreshToken || "";

      if (!steamId64 || !refreshToken) {
        this.setAuthState({
          sessionId,
          status: "error",
          error: "Sessão Steam autenticada sem token válido.",
        });
        return;
      }

      const existing = this.storage
        .getSteamAccounts()
        .find((a) => a.steamId64 === steamId64);

      let avatarUrl = existing?.avatarUrl ?? null;
      let displayName = existing?.displayName || accountName || steamId64;

      try {
        const communityRes = await fetch(
          `https://steamcommunity.com/profiles/${steamId64}/?xml=1`,
          {
            headers: {
              "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
            },
          }
        );
        if (communityRes.ok) {
          const xml = await communityRes.text();
          const avatarMatch =
            xml.match(/<avatarFull><!\[CDATA\[(.*?)\]\]><\/avatarFull>/i) ||
            xml.match(/<avatarMedium><!\[CDATA\[(.*?)\]\]><\/avatarMedium>/i);
          const nameMatch = xml.match(/<steamID><!\[CDATA\[(.*?)\]\]><\/steamID>/i);
          if (avatarMatch?.[1]) avatarUrl = avatarMatch[1].trim();
          if (nameMatch?.[1]) displayName = nameMatch[1].trim();
        }
      } catch {
        // ignore
      }

      this.storage.addSteamAccount({
        steamId64,
        accountName,
        displayName,
        avatarUrl,
        refreshToken,
        lastSyncAt: existing?.lastSyncAt ?? null,
        syncedGamesCount: existing?.syncedGamesCount ?? 0,
      });

      this.setAuthState({
        sessionId,
        status: "authenticated",
        steamId64,
        accountName,
        displayName,
        avatarUrl,
      });
      WindowManager.sendToAppWindows("on-store-accounts-updated");
      this.activeSession = null;

      try {
        const { SteamSocialService } = await import("../../social/steam-social-service");
        await SteamSocialService.connect(true);
        await this.syncLibrary();
      } catch (err) {
        logger.warn("[SteamStore] Post-login connect/sync warning", err);
      }
    });

    session.on("timeout", () => {
      if (this.activeSession !== session) return;
      this.activeSession = null;
      this.setAuthState({
        sessionId,
        status: "expired",
        error: "Tempo limite de autenticação Steam expirado.",
      });
    });

    session.on("error", (err) => {
      if (this.activeSession !== session) return;
      this.activeSession = null;
      this.setAuthState({
        sessionId,
        status: "error",
        error: err?.message || "Erro na autenticação Steam.",
      });
    });

    return { session, sessionId };
  }

  public async startQrLogin(): Promise<SteamLoginSessionStatus> {
    const { session, sessionId } = this.createSession();
    this.setAuthState({ sessionId, status: "pending" });

    try {
      const res = await session.startWithQR();
      const qrUrl = res.qrChallengeUrl ?? "";
      const qrDataUrl = qrUrl
        ? await QRCode.toDataURL(qrUrl, { width: 240, margin: 1 })
        : undefined;

      const state: SteamLoginSessionStatus = {
        sessionId,
        status: "qr-ready",
        qrChallengeUrl: qrUrl,
        qrDataUrl,
      };
      this.setAuthState(state);
      return state;
    } catch (err) {
      this.cleanupSession();
      const state: SteamLoginSessionStatus = {
        sessionId,
        status: "error",
        error: err instanceof Error ? err.message : "Falha ao gerar QR Steam.",
      };
      this.setAuthState(state);
      return state;
    }
  }

  public async startCredentialsLogin(
    username: string,
    password: string
  ): Promise<SteamLoginSessionStatus> {
    const { session, sessionId } = this.createSession();
    this.setAuthState({
      sessionId,
      status: "pending",
      accountName: username.trim(),
    });

    try {
      const res = await session.startWithCredentials({
        accountName: username.trim(),
        password,
      });

      if (res.actionRequired && Array.isArray(res.validActions)) {
        const deviceCode = res.validActions.find(
          (a) => a.type === EAuthSessionGuardType.DeviceCode
        );
        const emailCode = res.validActions.find(
          (a) => a.type === EAuthSessionGuardType.EmailCode
        );
        const deviceConfirm = res.validActions.find(
          (a) => a.type === EAuthSessionGuardType.DeviceConfirmation
        );

        const state: SteamLoginSessionStatus = {
          sessionId,
          status: "needs-guard",
          accountName: username.trim(),
          guardType: deviceCode
            ? "device-code"
            : emailCode
              ? "email-code"
              : deviceConfirm
                ? "device-confirmation"
                : "device-code",
          guardDomain: emailCode?.detail,
        };
        this.setAuthState(state);
        return state;
      }

      return this.authState;
    } catch (err) {
      this.cleanupSession();
      const state: SteamLoginSessionStatus = {
        sessionId,
        status: "error",
        error: err instanceof Error ? err.message : "Falha no login Steam.",
      };
      this.setAuthState(state);
      return state;
    }
  }

  public async submitGuardCode(
    code: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.activeSession) {
      return { ok: false, error: "Nenhuma sessão Steam aguardando código." };
    }
    try {
      await this.activeSession.submitSteamGuardCode(code.trim());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : "Código Steam Guard inválido.",
      };
    }
  }

  public cancelLogin(): void {
    this.cleanupSession();
    this.setAuthState({ sessionId: "", status: "idle" });
  }

  public updateProfileFromPersona(
    steamId64: string,
    displayName: string,
    avatarUrl: string | null
  ): void {
    const stored = this.storage.getSteam();
    if (!stored || stored.steamId64 !== steamId64) return;
    if (stored.displayName === displayName && stored.avatarUrl === avatarUrl) {
      return;
    }
    this.storage.setSteam({
      ...stored,
      displayName: displayName || stored.displayName,
      avatarUrl: avatarUrl ?? stored.avatarUrl,
    });
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }
}
