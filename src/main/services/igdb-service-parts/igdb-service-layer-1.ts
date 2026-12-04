import axios from "axios";
import type { UserPreferences } from "@types";
import { db, levelKeys } from "@main/level";
import { logger } from "@main/services/logger";
import { ENCRYPTED_IGDB_CLIENT_ID, ENCRYPTED_IGDB_CLIENT_SECRET, decryptIgdbVaultValue, IGDB_TOKEN_KEY } from "./igdb-service-shared";
import type { CachedOAuthToken, IgdbEnrichedGameDetails, CachedIgdbEntry } from "./igdb-service-shared";

export class IgdbServiceLayer1 {
  protected static memoryToken: CachedOAuthToken | null = null;

  protected static memoryCache = new Map<string, CachedIgdbEntry>();

  protected static pendingRequests = new Map<
    string,
    Promise<IgdbEnrichedGameDetails | null>
  >();

  protected static lastRequestTime = 0;

  protected static rateQueue: Promise<void> = Promise.resolve();

  public static async getCredentials(): Promise<{
    clientId: string;
    clientSecret: string;
    isCustom: boolean;
  }> {
    const prefs = (await db
      .get<string, UserPreferences | null>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })
      .catch(() => null)) as UserPreferences | null;

    const customId = prefs?.igdbClientId?.trim() || "";
    const customSecret = prefs?.igdbClientSecret?.trim() || "";

    if (customId && customSecret) {
      return { clientId: customId, clientSecret: customSecret, isCustom: true };
    }

    const envId = process.env.IGDB_CLIENT_ID?.trim() || "";
    const envSecret = process.env.IGDB_CLIENT_SECRET?.trim() || "";
    if (envId && envSecret) {
      return { clientId: envId, clientSecret: envSecret, isCustom: false };
    }

    return {
      clientId: decryptIgdbVaultValue(ENCRYPTED_IGDB_CLIENT_ID),
      clientSecret: decryptIgdbVaultValue(ENCRYPTED_IGDB_CLIENT_SECRET),
      isCustom: false,
    };
  }

  public static async saveCredentials(
    clientId: string,
    clientSecret: string
  ): Promise<void> {
    const prefs =
      ((await db
        .get<string, UserPreferences | null>(levelKeys.userPreferences, {
          valueEncoding: "json",
        })
        .catch(() => null)) as UserPreferences | null) ?? {};

    await db.put(
      levelKeys.userPreferences,
      {
        ...prefs,
        igdbClientId: clientId.trim() || null,
        igdbClientSecret: clientSecret.trim() || null,
      },
      { valueEncoding: "json" }
    );
    this.memoryToken = null;
    await db.del(IGDB_TOKEN_KEY).catch(() => {});
  }

  protected static async enqueueRateLimit(): Promise<void> {
    const next = this.rateQueue.then(async () => {
      const now = Date.now();
      const waitMs = Math.max(0, 270 - (now - this.lastRequestTime));
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
      this.lastRequestTime = Date.now();
    });
    this.rateQueue = next.catch(() => {});
    return next;
  }

  protected static async getAccessToken(forceRefresh = false): Promise<{
    clientId: string;
    accessToken: string;
  } | null> {
    const { clientId, clientSecret } = await this.getCredentials();
    if (!clientId || !clientSecret) return null;

    const now = Date.now();
    const safetyWindowMs = 5 * 60 * 1000;

    if (
      !forceRefresh &&
      this.memoryToken &&
      this.memoryToken.clientId === clientId &&
      this.memoryToken.expiresAt - safetyWindowMs > now
    ) {
      return {
        clientId,
        accessToken: this.memoryToken.accessToken,
      };
    }

    if (!forceRefresh) {
      const persisted = (await db
        .get<string, CachedOAuthToken | null>(IGDB_TOKEN_KEY, {
          valueEncoding: "json",
        })
        .catch(() => null)) as CachedOAuthToken | null;
      if (
        persisted &&
        persisted.clientId === clientId &&
        persisted.expiresAt - safetyWindowMs > now
      ) {
        this.memoryToken = persisted;
        return { clientId, accessToken: persisted.accessToken };
      }
    }

    try {
      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials",
      });
      const res = await axios.post<{
        access_token: string;
        expires_in: number;
      }>("https://id.twitch.tv/oauth2/token", params.toString(), {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        timeout: 12000,
      });

      const tokenObj: CachedOAuthToken = {
        accessToken: res.data.access_token,
        expiresAt: now + (res.data.expires_in || 3600) * 1000,
        clientId,
      };
      this.memoryToken = tokenObj;
      await db
        .put(IGDB_TOKEN_KEY, tokenObj, { valueEncoding: "json" })
        .catch(() => {});

      return { clientId, accessToken: tokenObj.accessToken };
    } catch (err) {
      logger.warn("[IGDB] Failed to acquire Twitch OAuth2 token:", err);
      return null;
    }
  }

  protected static async postIgdb<T>(
    endpoint: string,
    apicalypseQuery: string
  ): Promise<T | null> {
    const auth = await this.getAccessToken(false);
    if (!auth) return null;

    await this.enqueueRateLimit();

    const execute = async (token: string) => {
      const res = await axios.post<T>(
        `https://api.igdb.com/v4/${endpoint}`,
        apicalypseQuery,
        {
          headers: {
            "Client-ID": auth.clientId,
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "Content-Type": "text/plain",
          },
          timeout: 12000,
        }
      );
      return res.data;
    };

    try {
      return await execute(auth.accessToken);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      if (status === 401) {
        const refreshed = await this.getAccessToken(true);
        if (refreshed) {
          try {
            return await execute(refreshed.accessToken);
          } catch (retryErr) {
            logger.warn(`[IGDB] Retry failed for ${endpoint}:`, retryErr);
            return null;
          }
        }
      }
      logger.warn(`[IGDB] Request failed for ${endpoint}:`, err);
      return null;
    }
  }

  public static async testConnection(): Promise<{
    ok: boolean;
    message: string;
    clientIdMasked: string;
  }> {
    const { clientId } = await this.getCredentials();
    const masked =
      clientId.length > 8
        ? `${clientId.slice(0, 4)}••••${clientId.slice(-4)}`
        : clientId;
    const auth = await this.getAccessToken(true);
    if (!auth) {
      return {
        ok: false,
        message:
          "Falha ao autenticar na Twitch OAuth2. Verifique Client ID e Secret.",
        clientIdMasked: masked,
      };
    }

    const res = await this.postIgdb<Array<{ id: number; name: string }>>(
      "platforms",
      "fields id,name; where id = (130, 508, 14); limit 5;"
    );
    if (!res || res.length === 0) {
      return {
        ok: false,
        message: "Token obtido, mas a consulta à API IGDB v4 falhou.",
        clientIdMasked: masked,
      };
    }
    return {
      ok: true,
      message: `Conectado à API IGDB v4 (${res.map((p) => p.name).join(", ")})`,
      clientIdMasked: masked,
    };
  }
}
