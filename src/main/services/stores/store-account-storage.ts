import { StoreAccountStorageLayer1 } from "./store-account-storage-parts/store-account-storage-layer-1";
import type { StoredXboxAccount, StoredLunaAccount, StoredGeForceNowAccount } from "./store-account-storage-parts/store-account-storage-shared";
export * from "./store-account-storage-parts/store-account-storage-shared";

export class StoreAccountStorage extends StoreAccountStorageLayer1 {
  public getXboxAccounts(): StoredXboxAccount[] {
    const data = this.load();
    if (Array.isArray(data.xboxAccounts) && data.xboxAccounts.length > 0) {
      return data.xboxAccounts;
    }
    return data.xbox ? [data.xbox] : [];
  }

  public getXbox(): StoredXboxAccount | null {
    const list = this.getXboxAccounts();
    return list[0] ?? null;
  }

  public setXbox(account: StoredXboxAccount | null): void {
    const current = this.load();
    if (account) {
      current.xbox = account;
      const list = this.getXboxAccounts().filter(
        (a) => a.gamertag.toLowerCase() !== account.gamertag.toLowerCase()
      );
      current.xboxAccounts = [account, ...list];
    } else {
      delete current.xbox;
      delete current.xboxAccounts;
    }
    this.save(current);
  }

  public addXboxAccount(account: StoredXboxAccount): void {
    this.setXbox(account);
  }

  public removeXboxAccount(gamertag: string): void {
    const current = this.load();
    const remaining = this.getXboxAccounts().filter(
      (a) => a.gamertag.toLowerCase() !== gamertag.toLowerCase()
    );
    current.xboxAccounts = remaining;
    current.xbox = remaining[0];
    if (remaining.length === 0) {
      delete current.xbox;
      delete current.xboxAccounts;
    }
    this.save(current);
  }

  public setPrimaryXboxAccount(gamertag: string): void {
    const current = this.load();
    const list = this.getXboxAccounts();
    const target = list.find(
      (a) => a.gamertag.toLowerCase() === gamertag.toLowerCase()
    );
    if (!target) return;
    const remaining = list.filter(
      (a) => a.gamertag.toLowerCase() !== gamertag.toLowerCase()
    );
    current.xbox = target;
    current.xboxAccounts = [target, ...remaining];
    this.save(current);
  }

  public renameXboxAccount(currentGamertag: string, newGamertag: string): boolean {
    const trimmed = newGamertag.trim();
    if (!trimmed) return false;
    const current = this.load();
    const list = this.getXboxAccounts();
    const idx = list.findIndex(
      (a) => a.gamertag.toLowerCase() === currentGamertag.toLowerCase()
    );
    if (idx === -1) return false;
    const existing = list[idx];
    const updated: StoredXboxAccount = {
      ...existing,
      gamertag: trimmed,
      avatarUrl:
        existing.avatarUrl && !existing.avatarUrl.includes("api.dicebear.com")
          ? existing.avatarUrl
          : `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(trimmed)}&backgroundColor=107c10`,
    };
    const nextList = list
      .map((a, i) => (i === idx ? updated : a))
      .filter((a, i, arr) => arr.findIndex((x) => x.gamertag.toLowerCase() === a.gamertag.toLowerCase()) === i);
    current.xboxAccounts = nextList;
    current.xbox = nextList[0];
    this.save(current);
    return true;
  }

  public getLunaAccounts(): StoredLunaAccount[] {
    const data = this.load();
    if (Array.isArray(data.lunaAccounts) && data.lunaAccounts.length > 0) {
      return data.lunaAccounts;
    }
    return data.luna ? [data.luna] : [];
  }

  public getLuna(): StoredLunaAccount | null {
    const list = this.getLunaAccounts();
    return list[0] ?? null;
  }

  public setLuna(account: StoredLunaAccount | null): void {
    const current = this.load();
    if (account) {
      current.luna = account;
      const list = this.getLunaAccounts().filter(
        (a) => a.accountName.toLowerCase() !== account.accountName.toLowerCase()
      );
      current.lunaAccounts = [account, ...list];
    } else {
      delete current.luna;
      delete current.lunaAccounts;
    }
    this.save(current);
  }

  public addLunaAccount(account: StoredLunaAccount): void {
    this.setLuna(account);
  }

  public removeLunaAccount(accountName: string): void {
    const current = this.load();
    const remaining = this.getLunaAccounts().filter(
      (a) => a.accountName.toLowerCase() !== accountName.toLowerCase()
    );
    current.lunaAccounts = remaining;
    current.luna = remaining[0];
    if (remaining.length === 0) {
      delete current.luna;
      delete current.lunaAccounts;
    }
    this.save(current);
  }

  public renameLunaAccount(currentName: string, newName: string): boolean {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    const current = this.load();
    const list = this.getLunaAccounts();
    const idx = list.findIndex(
      (a) => a.accountName.toLowerCase() === currentName.toLowerCase()
    );
    if (idx === -1) return false;
    const existing = list[idx];
    const updated: StoredLunaAccount = {
      ...existing,
      accountName: trimmed,
      avatarUrl:
        existing.avatarUrl && !existing.avatarUrl.includes("api.dicebear.com")
          ? existing.avatarUrl
          : `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(trimmed)}&backgroundColor=4f46e5`,
    };
    const nextList = list
      .map((a, i) => (i === idx ? updated : a))
      .filter((a, i, arr) => arr.findIndex((x) => x.accountName.toLowerCase() === a.accountName.toLowerCase()) === i);
    current.lunaAccounts = nextList;
    current.luna = nextList[0];
    this.save(current);
    return true;
  }

  public getCloudStreamQuality(): import("@types").CloudStreamQualityProfile {
    return this.load().cloudStreamQuality ?? "1080p60";
  }

  public setCloudStreamQuality(
    quality: import("@types").CloudStreamQualityProfile
  ): void {
    const current = this.load();
    current.cloudStreamQuality = quality;
    this.save(current);
  }

  public getCloudStreamRegion(): import("@types").CloudStreamServerRegion {
    return this.load().cloudStreamRegion ?? "auto";
  }

  public setCloudStreamRegion(
    region: import("@types").CloudStreamServerRegion
  ): void {
    const current = this.load();
    current.cloudStreamRegion = region;
    this.save(current);
  }

  public getGeForceNowAccounts(): StoredGeForceNowAccount[] {
    const data = this.load();
    if (
      Array.isArray(data.geforceNowAccounts) &&
      data.geforceNowAccounts.length > 0
    ) {
      return data.geforceNowAccounts;
    }
    return data.geforceNow ? [data.geforceNow] : [];
  }

  public getGeForceNow(): StoredGeForceNowAccount | null {
    const list = this.getGeForceNowAccounts();
    return list[0] ?? null;
  }

  public setGeForceNow(account: StoredGeForceNowAccount | null): void {
    const current = this.load();
    if (account) {
      current.geforceNow = account;
      const list = this.getGeForceNowAccounts().filter(
        (a) => a.accountName.toLowerCase() !== account.accountName.toLowerCase()
      );
      current.geforceNowAccounts = [account, ...list];
    } else {
      delete current.geforceNow;
      delete current.geforceNowAccounts;
    }
    this.save(current);
  }

  public addGeForceNowAccount(account: StoredGeForceNowAccount): void {
    this.setGeForceNow(account);
  }

  public removeGeForceNowAccount(accountName: string): void {
    const current = this.load();
    const remaining = this.getGeForceNowAccounts().filter(
      (a) => a.accountName.toLowerCase() !== accountName.toLowerCase()
    );
    current.geforceNowAccounts = remaining;
    current.geforceNow = remaining[0];
    if (remaining.length === 0) {
      delete current.geforceNow;
      delete current.geforceNowAccounts;
    }
    this.save(current);
  }

  public renameGeForceNowAccount(currentName: string, newName: string): boolean {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    const current = this.load();
    const list = this.getGeForceNowAccounts();
    const idx = list.findIndex(
      (a) => a.accountName.toLowerCase() === currentName.toLowerCase()
    );
    if (idx === -1) return false;
    const existing = list[idx];
    const updated: StoredGeForceNowAccount = {
      ...existing,
      accountName: trimmed,
      avatarUrl:
        existing.avatarUrl && !existing.avatarUrl.includes("api.dicebear.com")
          ? existing.avatarUrl
          : `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(trimmed)}&backgroundColor=76b900`,
    };
    const nextList = list
      .map((a, i) => (i === idx ? updated : a))
      .filter((a, i, arr) => arr.findIndex((x) => x.accountName.toLowerCase() === a.accountName.toLowerCase()) === i);
    current.geforceNowAccounts = nextList;
    current.geforceNow = nextList[0];
    this.save(current);
    return true;
  }

  public getGeForceNowSettings(): import("@types").GeForceNowSettings {
    const stored = this.load().geforceNowSettings;
    return {
      unlockHighFpsResolution: stored?.unlockHighFpsResolution ?? true,
      autoMuteOnBlur: stored?.autoMuteOnBlur ?? false,
      inactivityNotification: stored?.inactivityNotification ?? true,
      autoRefocusOnInactivity: stored?.autoRefocusOnInactivity ?? true,
      macosAwdlAntiLag: stored?.macosAwdlAntiLag ?? (process.platform === "darwin"),
      serverRegion: stored?.serverRegion ?? "auto",
    };
  }

  public setGeForceNowSettings(
    partial: Partial<import("@types").GeForceNowSettings>
  ): import("@types").GeForceNowSettings {
    const current = this.load();
    const next: import("@types").GeForceNowSettings = {
      ...this.getGeForceNowSettings(),
      ...partial,
    };
    current.geforceNowSettings = next;
    this.save(current);
    return next;
  }

  public getSocialUserPresence(): import("@types").UserPresenceStatus {
    return this.load().socialUserPresence ?? "online";
  }

  public setSocialUserPresence(status: import("@types").UserPresenceStatus): void {
    const current = this.load();
    current.socialUserPresence = status;
    this.save(current);
  }
}
