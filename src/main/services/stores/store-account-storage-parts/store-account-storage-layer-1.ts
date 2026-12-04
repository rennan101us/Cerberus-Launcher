import fs from "node:fs";
import path from "node:path";
import { getDefaultSafeStorage, getDefaultStoreAccountsFilePath } from "./store-account-storage-shared";
import type { StoredSteamAccount, StoredEpicAccount, StoredGogAccount, StoredAccountsData, SerializedAccountsEnvelope, SafeStorageLike } from "./store-account-storage-shared";

export class StoreAccountStorageLayer1 {
  protected readonly filePath: string;

  protected readonly cryptoBackend: SafeStorageLike | null;

  constructor(
    filePath: string = getDefaultStoreAccountsFilePath(),
    cryptoBackend: SafeStorageLike | null = getDefaultSafeStorage()
  ) {
    this.filePath = filePath;
    this.cryptoBackend = cryptoBackend;
  }

  protected get cloudMetaPath(): string {
    return `${this.filePath}.cloud-meta.json`;
  }

  protected loadCloudMetaFallback(): StoredAccountsData {
    try {
      if (!fs.existsSync(this.cloudMetaPath)) return {};
      const raw = fs.readFileSync(this.cloudMetaPath, "utf8");
      return JSON.parse(raw) as StoredAccountsData;
    } catch {
      return {};
    }
  }

  public load(): StoredAccountsData {
    try {
      if (!fs.existsSync(this.filePath)) return {};
      const raw = fs.readFileSync(this.filePath, "utf8");
      if (!raw.trim()) return {};

      const parsed = JSON.parse(raw) as
        | SerializedAccountsEnvelope
        | StoredAccountsData;

      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "payload" in parsed &&
        typeof parsed.payload === "string"
      ) {
        if (parsed.encrypted) {
          if (!this.cryptoBackend?.isEncryptionAvailable()) {
            return this.loadCloudMetaFallback();
          }
          const decrypted = this.cryptoBackend.decryptString(
            Buffer.from(parsed.payload, "base64")
          );
          return JSON.parse(decrypted) as StoredAccountsData;
        }
        return JSON.parse(parsed.payload) as StoredAccountsData;
      }

      return parsed as StoredAccountsData;
    } catch {
      return this.loadCloudMetaFallback();
    }
  }

  protected saveCloudMetaFallback(data: StoredAccountsData): void {
    try {
      const cloudOnly: StoredAccountsData = {};
      if (data.luna) cloudOnly.luna = data.luna;
      if (data.lunaAccounts) cloudOnly.lunaAccounts = data.lunaAccounts;
      if (data.xbox) cloudOnly.xbox = data.xbox;
      if (data.xboxAccounts) cloudOnly.xboxAccounts = data.xboxAccounts;
      if (data.geforceNow) cloudOnly.geforceNow = data.geforceNow;
      if (data.geforceNowAccounts) {
        cloudOnly.geforceNowAccounts = data.geforceNowAccounts;
      }
      if (data.geforceNowSettings) {
        cloudOnly.geforceNowSettings = data.geforceNowSettings;
      }
      fs.writeFileSync(
        this.cloudMetaPath,
        JSON.stringify(cloudOnly, null, 2),
        "utf8"
      );
    } catch {
      // Best-effort non-secret fallback
    }
  }

  public save(data: StoredAccountsData): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    this.saveCloudMetaFallback(data);
    const serialized = JSON.stringify(data);

    let envelope: SerializedAccountsEnvelope;
    if (this.cryptoBackend?.isEncryptionAvailable()) {
      envelope = {
        encrypted: true,
        payload: this.cryptoBackend
          .encryptString(serialized)
          .toString("base64"),
      };
    } else {
      envelope = {
        encrypted: false,
        payload: serialized,
      };
    }

    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(envelope, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.renameSync(tempPath, this.filePath);
  }

  public getSteamAccounts(): StoredSteamAccount[] {
    const data = this.load();
    if (Array.isArray(data.steamAccounts) && data.steamAccounts.length > 0) {
      return data.steamAccounts;
    }
    return data.steam ? [data.steam] : [];
  }

  public getSteam(): StoredSteamAccount | null {
    const list = this.getSteamAccounts();
    return list[0] ?? null;
  }

  public setSteam(account: StoredSteamAccount | null): void {
    const current = this.load();
    if (account) {
      current.steam = account;
      const list = this.getSteamAccounts().filter(
        (a) => a.steamId64 !== account.steamId64
      );
      current.steamAccounts = [account, ...list];
    } else {
      delete current.steam;
      delete current.steamAccounts;
    }
    this.save(current);
  }

  public addSteamAccount(account: StoredSteamAccount): void {
    this.setSteam(account);
  }

  public removeSteamAccount(steamId64: string): void {
    const current = this.load();
    const remaining = this.getSteamAccounts().filter(
      (a) => a.steamId64 !== steamId64
    );
    current.steamAccounts = remaining;
    current.steam = remaining[0];
    if (remaining.length === 0) {
      delete current.steam;
      delete current.steamAccounts;
    }
    this.save(current);
  }

  public getEpicAccounts(): StoredEpicAccount[] {
    const data = this.load();
    if (Array.isArray(data.epicAccounts) && data.epicAccounts.length > 0) {
      return data.epicAccounts;
    }
    return data.epic ? [data.epic] : [];
  }

  public getEpic(): StoredEpicAccount | null {
    const list = this.getEpicAccounts();
    return list[0] ?? null;
  }

  public setEpic(account: StoredEpicAccount | null): void {
    const current = this.load();
    if (account) {
      current.epic = account;
      const list = this.getEpicAccounts().filter(
        (a) => a.accountId !== account.accountId
      );
      current.epicAccounts = [account, ...list];
    } else {
      delete current.epic;
      delete current.epicAccounts;
    }
    this.save(current);
  }

  public addEpicAccount(account: StoredEpicAccount): void {
    this.setEpic(account);
  }

  public removeEpicAccount(accountId: string): void {
    const current = this.load();
    const remaining = this.getEpicAccounts().filter(
      (a) => a.accountId !== accountId
    );
    current.epicAccounts = remaining;
    current.epic = remaining[0];
    if (remaining.length === 0) {
      delete current.epic;
      delete current.epicAccounts;
    }
    this.save(current);
  }

  public getGogAccounts(): StoredGogAccount[] {
    const data = this.load();
    if (Array.isArray(data.gogAccounts) && data.gogAccounts.length > 0) {
      return data.gogAccounts;
    }
    return data.gog ? [data.gog] : [];
  }

  public getGog(): StoredGogAccount | null {
    const list = this.getGogAccounts();
    return list[0] ?? null;
  }

  public setGog(account: StoredGogAccount | null): void {
    const current = this.load();
    if (account) {
      current.gog = account;
      const list = this.getGogAccounts().filter(
        (a) => a.userId !== account.userId
      );
      current.gogAccounts = [account, ...list];
    } else {
      delete current.gog;
      delete current.gogAccounts;
    }
    this.save(current);
  }

  public addGogAccount(account: StoredGogAccount): void {
    this.setGog(account);
  }

  public removeGogAccount(userId: string): void {
    const current = this.load();
    const remaining = this.getGogAccounts().filter((a) => a.userId !== userId);
    current.gogAccounts = remaining;
    current.gog = remaining[0];
    if (remaining.length === 0) {
      delete current.gog;
      delete current.gogAccounts;
    }
    this.save(current);
  }
}
