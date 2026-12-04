import fs from "node:fs";
import path from "node:path";
import type { StoreAccount } from "@types";
import { openEpicAuthWindow } from "@main/services/epic/auth-window";
import { logger } from "@main/services/logger";
import { getLegendaryConfigDir, runLegendary } from "../legendary-cli";
import { StoreAccountStorage } from "../store-account-storage";
import { EPIC_LAUNCHER_BASIC_AUTH, EPIC_OAUTH_TOKEN_URL, EPIC_OAUTH_EXCHANGE_URL } from "./epic-store-service-shared";
import type { LegendaryUserJson, LegendaryInstalledEntry } from "./epic-store-service-shared";

export class EpicStoreServiceImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected activeAuthWindow: ReturnType<typeof openEpicAuthWindow> | null = null;

  protected syncing = false;

  protected disconnecting = false;

  protected authRequests = new AbortController();

  public readLegendaryUser(): LegendaryUserJson | null {
    try {
      const userPath = path.join(getLegendaryConfigDir(), "user.json");
      if (!fs.existsSync(userPath)) return null;
      return JSON.parse(fs.readFileSync(userPath, "utf8")) as LegendaryUserJson;
    } catch {
      return null;
    }
  }

  protected writeLegendaryUser(user: LegendaryUserJson): void {
    const userPath = path.join(getLegendaryConfigDir(), "user.json");
    fs.mkdirSync(path.dirname(userPath), { recursive: true });
    const tmpPath = `${userPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(user, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.renameSync(tmpPath, userPath);
  }

  public getAccounts(): StoreAccount[] {
    const storedList = this.storage.getEpicAccounts();
    const user = this.disconnecting ? null : this.readLegendaryUser();
    const activeId = user?.access_token ? user.account_id : undefined;
    if (activeId && !storedList.some((entry) => entry.accountId === activeId)) {
      storedList.unshift({
        accountId: activeId,
        displayName: user?.displayName || activeId,
        lastSyncAt: null,
        syncedGamesCount: 0,
      });
    }
    return storedList.map((stored) => ({
      provider: "epic",
      connected: stored.accountId === activeId,
      accountId: stored.accountId,
      displayName: stored.displayName || stored.accountId,
      avatarUrl: stored.avatarUrl || null,
      lastSyncAt: stored.lastSyncAt,
      syncedGamesCount: stored.syncedGamesCount,
    }));
  }

  public getAccount(): StoreAccount {
    return this.getAccounts().find((account) => account.connected) ??
      { provider: "epic", connected: false };
  }

  public async getValidAccessToken(): Promise<{
    accountId: string;
    accessToken: string;
    displayName: string;
  } | null> {
    const signal = this.authRequests.signal;
    if (signal.aborted) return null;
    const user = this.readLegendaryUser();
    if (!user?.account_id || !user?.access_token) return null;

    const expiresAtMs = user.expires_at ? Date.parse(user.expires_at) : 0;
    const needsRefresh =
      !expiresAtMs ||
      Number.isNaN(expiresAtMs) ||
      expiresAtMs - Date.now() < 300_000;

    if (!needsRefresh) {
      return {
        accountId: user.account_id,
        accessToken: user.access_token,
        displayName: user.displayName || user.account_id,
      };
    }

    if (user.refresh_token) {
      try {
        const body = new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: user.refresh_token,
        });
        const response = await fetch(EPIC_OAUTH_TOKEN_URL, {
          method: "POST",
          signal,
          headers: {
            Authorization: EPIC_LAUNCHER_BASIC_AUTH,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: body.toString(),
        });
        if (response.ok) {
          const data = (await response.json()) as LegendaryUserJson;
          if (signal.aborted || this.readLegendaryUser()?.account_id !== user.account_id) return null;
          const updated: LegendaryUserJson = {
            ...user,
            ...data,
          };
          this.writeLegendaryUser(updated);
          if (updated.account_id && updated.access_token) {
            return {
              accountId: updated.account_id,
              accessToken: updated.access_token,
              displayName: updated.displayName || updated.account_id,
            };
          }
        }
      } catch (err) {
        logger.warn(
          "[EpicStore] Direct token refresh failed, trying legendary status",
          err
        );
      }
    }

    if (signal.aborted) return null;
    await runLegendary(["status"], { signal }).catch(() => null);
    if (signal.aborted) return null;
    const refreshed = this.readLegendaryUser();
    if (!refreshed?.account_id || !refreshed?.access_token) return null;
    return {
      accountId: refreshed.account_id,
      accessToken: refreshed.access_token,
      displayName: refreshed.displayName || refreshed.account_id,
    };
  }

  public async generateExchangeCode(): Promise<string | null> {
    try {
      const signal = this.authRequests.signal;
      const tokenInfo = await this.getValidAccessToken();
      if (!tokenInfo?.accessToken || signal.aborted) return null;

      const response = await fetch(EPIC_OAUTH_EXCHANGE_URL, {
        method: "GET",
        signal,
        headers: {
          Authorization: `Bearer ${tokenInfo.accessToken}`,
          Accept: "application/json",
        },
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { code?: string };
      return typeof data?.code === "string" && data.code.trim().length > 0
        ? data.code.trim()
        : null;
    } catch (err) {
      logger.warn("[EpicStore] Failed to generate OAuth exchange code", err);
      return null;
    }
  }

  public readInstalledMap(): Record<string, LegendaryInstalledEntry> {
    try {
      const installedPath = path.join(
        getLegendaryConfigDir(),
        "installed.json"
      );
      if (!fs.existsSync(installedPath)) return {};
      return JSON.parse(fs.readFileSync(installedPath, "utf8")) as Record<
        string,
        LegendaryInstalledEntry
      >;
    } catch {
      return {};
    }
  }
}
