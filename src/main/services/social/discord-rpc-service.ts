import net from "node:net";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { logger } from "@main/services/logger";
import { db, levelKeys } from "@main/level";
import type { UserPreferences } from "@types";

const CERBERUS_DISCORD_CLIENT_ID = "1342938472918491146";

const OPCODES = {
  HANDSHAKE: 0,
  FRAME: 1,
  CLOSE: 2,
  PING: 3,
  PONG: 4,
} as const;

export interface DiscordActivityOptions {
  title: string;
  coverImageUrl?: string | null;
  startedAt?: number;
}

export class DiscordRpcService {
  private static socket: net.Socket | null = null;
  private static isConnecting = false;
  private static isReady = false;
  private static currentActivity: DiscordActivityOptions | null = null;

  public static async isEnabled(): Promise<boolean> {
    try {
      const prefs = (await db.get<string, UserPreferences>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      )) as UserPreferences;
      return prefs?.discordRpcEnabled ?? true;
    } catch {
      return true;
    }
  }

  private static getIpcSocketPaths(): string[] {
    const paths: string[] = [];
    if (process.platform === "win32") {
      for (let i = 0; i < 10; i++) {
        paths.push(`\\\\?\\pipe\\discord-ipc-${i}`);
      }
    } else {
      const prefixes = [
        process.env.XDG_RUNTIME_DIR,
        process.env.TMPDIR,
        os.tmpdir(),
        "/tmp",
      ].filter((p): p is string => Boolean(p));

      for (const prefix of prefixes) {
        for (let i = 0; i < 10; i++) {
          paths.push(path.join(prefix, `discord-ipc-${i}`));
        }
      }
    }
    return Array.from(new Set(paths));
  }

  private static encodePacket(opcode: number, payload: object): Buffer {
    const jsonStr = JSON.stringify(payload);
    const len = Buffer.byteLength(jsonStr);
    const buf = Buffer.alloc(8 + len);
    buf.writeInt32LE(opcode, 0);
    buf.writeInt32LE(len, 4);
    buf.write(jsonStr, 8, len, "utf8");
    return buf;
  }

  public static async connect(): Promise<boolean> {
    if (this.socket && this.isReady) return true;
    if (this.isConnecting) return false;

    const enabled = await this.isEnabled();
    if (!enabled) return false;

    this.isConnecting = true;
    const socketPaths = this.getIpcSocketPaths();

    for (const socketPath of socketPaths) {
      const connected = await new Promise<boolean>((resolve) => {
        const sock = net.createConnection(socketPath, () => {
          this.socket = sock;
          this.setupSocketListeners(sock);
          // Send handshake
          sock.write(
            this.encodePacket(OPCODES.HANDSHAKE, {
              v: 1,
              client_id: CERBERUS_DISCORD_CLIENT_ID,
            })
          );
          resolve(true);
        });

        sock.once("error", () => {
          sock.destroy();
          resolve(false);
        });

        sock.setTimeout(1500, () => {
          sock.destroy();
          resolve(false);
        });
      });

      if (connected) {
        this.isConnecting = false;
        return true;
      }
    }

    this.isConnecting = false;
    return false;
  }

  private static setupSocketListeners(sock: net.Socket) {
    sock.on("data", (data) => {
      try {
        if (data.length < 8) return;
        const len = data.readInt32LE(4);
        if (data.length >= 8 + len) {
          const payloadStr = data.toString("utf8", 8, 8 + len);
          const parsed = JSON.parse(payloadStr);
          if (parsed.evt === "READY") {
            this.isReady = true;
            logger.info("[DiscordRpc] Connected to Discord client");
            if (this.currentActivity) {
              this.sendActivity(this.currentActivity);
            }
          }
        }
      } catch {
        // non-fatal
      }
    });

    sock.on("close", () => {
      this.isReady = false;
      this.socket = null;
    });

    sock.on("error", () => {
      this.isReady = false;
      this.socket = null;
    });
  }

  private static sendActivity(activity: DiscordActivityOptions | null) {
    if (!this.socket || !this.isReady) return;

    const payload = {
      cmd: "SET_ACTIVITY",
      args: {
        pid: process.pid,
        activity: activity
          ? {
              details: activity.title,
              state: "Cerberus Launcher",
              timestamps: {
                start: Math.floor((activity.startedAt || Date.now()) / 1000),
              },
              assets: {
                large_image:
                  activity.coverImageUrl &&
                  activity.coverImageUrl.startsWith("http")
                    ? activity.coverImageUrl
                    : "cerberus",
                large_text: activity.title,
                small_image: "cerberus",
                small_text: "Cerberus",
              },
            }
          : null,
      },
      nonce: crypto.randomUUID(),
    };

    try {
      this.socket.write(this.encodePacket(OPCODES.FRAME, payload));
    } catch {
      // non-fatal
    }
  }

  public static async setActivity(activity: DiscordActivityOptions): Promise<void> {
    const enabled = await this.isEnabled();
    if (!enabled) return;

    this.currentActivity = activity;

    if (!this.socket || !this.isReady) {
      await this.connect();
    } else {
      this.sendActivity(activity);
    }
  }

  public static async clearActivity(): Promise<void> {
    this.currentActivity = null;
    if (this.socket && this.isReady) {
      this.sendActivity(null);
    }
  }

  public static disconnect(): void {
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // ignore
      }
      this.socket = null;
      this.isReady = false;
    }
  }
}
