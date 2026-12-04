import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type {
  CerberusAgentMessage,
  CerberusCompanionMood,
  CerberusInteractionChannel,
  CerberusSessionSnapshot,
} from "@types";

const MAX_STORED_MESSAGES = 80;

type SessionListener = (snapshot: CerberusSessionSnapshot) => void;

export class CompanionSessionStore {
  private static persistPath: string | null = null;
  private static initialized = false;
  private static version = 0;
  private static messages: CerberusAgentMessage[] = [];
  private static isProcessing = false;
  private static activeChannel: CerberusInteractionChannel | undefined = undefined;
  private static mood: CerberusCompanionMood = "neutral";
  private static activeGameTitle: string | null = null;
  private static updatedAt = Date.now();
  private static readonly listeners = new Set<SessionListener>();

  public static setPersistPathForTests(filePath?: string | null): void {
    this.persistPath = filePath ?? null;
    this.initialized = false;
    this.version = 0;
    this.messages = [];
    this.isProcessing = false;
    this.activeChannel = undefined;
    this.mood = "neutral";
    this.activeGameTitle = null;
    this.updatedAt = Date.now();
  }

  private static async resolvePersistPath(): Promise<string> {
    if (this.persistPath) return this.persistPath;
    try {
      const electron = await import("electron");
      const app = electron.app || (electron.default as any)?.app;
      if (app?.getPath) {
        this.persistPath = path.join(
          app.getPath("userData"),
          "brain",
          "companion_session.json"
        );
        return this.persistPath;
      }
    } catch {}
    this.persistPath = path.join(
      process.cwd(),
      ".cerberus-brain",
      "companion_session.json"
    );
    return this.persistPath;
  }

  public static async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const filePath = await this.resolvePersistPath();
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<CerberusSessionSnapshot>;
      if (Array.isArray(parsed.messages)) {
        this.messages = parsed.messages
          .filter((m) => m && typeof m.content === "string")
          .slice(-MAX_STORED_MESSAGES);
      }
      if (parsed.mood) {
        this.mood = parsed.mood;
      }
      this.updatedAt =
        typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now();
    } catch {
      // Fresh session
    }
  }

  private static async persist(): Promise<void> {
    try {
      const filePath = await this.resolvePersistPath();
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const payload = {
        messages: this.messages.slice(-MAX_STORED_MESSAGES).map((m) => ({
          ...m,
          // Avoid bloating disk with raw TTS audio blobs
          audioBase64: undefined,
        })),
        mood: this.mood,
        updatedAt: this.updatedAt,
      };
      await fs.writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
    } catch {
      // Ignore disk errors in read-only or test sandboxes
    }
  }

  private static emit(): void {
    this.version += 1;
    this.updatedAt = Date.now();
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {}
    }
  }

  public static subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public static getSnapshot(): CerberusSessionSnapshot {
    return {
      version: this.version,
      messages: this.messages.map((m) => ({ ...m })),
      isProcessing: this.isProcessing,
      activeChannel: this.activeChannel,
      mood: this.mood,
      activeGameTitle: this.activeGameTitle,
      updatedAt: this.updatedAt,
    };
  }

  public static async appendUserMessage(input: {
    id?: string;
    content: string;
    channel?: CerberusInteractionChannel;
    imageUrl?: string;
  }): Promise<CerberusAgentMessage> {
    await this.init();
    const msg: CerberusAgentMessage = {
      id: input.id || `user-${randomUUID()}`,
      role: "user",
      content: input.content,
      timestamp: Date.now(),
      channel: input.channel,
      imageUrl: input.imageUrl,
    };
    this.messages = [...this.messages, msg].slice(-MAX_STORED_MESSAGES);
    this.emit();
    void this.persist();
    return msg;
  }

  public static async appendAssistantMessage(
    msg: CerberusAgentMessage,
    channel?: CerberusInteractionChannel
  ): Promise<CerberusAgentMessage> {
    await this.init();
    const normalized: CerberusAgentMessage = {
      ...msg,
      id: msg.id || `assistant-${randomUUID()}`,
      role: "assistant",
      timestamp: msg.timestamp || Date.now(),
      channel: msg.channel || channel,
      mood: msg.mood || this.mood,
    };
    const existingIdx = this.messages.findIndex((m) => m.id === normalized.id);
    if (existingIdx >= 0) {
      const next = [...this.messages];
      next[existingIdx] = normalized;
      this.messages = next;
    } else {
      this.messages = [...this.messages, normalized].slice(-MAX_STORED_MESSAGES);
    }
    this.emit();
    void this.persist();
    return normalized;
  }

  public static setProcessing(
    processing: boolean,
    channel?: CerberusInteractionChannel
  ): void {
    this.isProcessing = processing;
    this.activeChannel = processing ? channel : undefined;
    this.emit();
  }

  public static setMood(mood: CerberusCompanionMood): void {
    if (this.mood === mood) return;
    this.mood = mood;
    this.emit();
    void this.persist();
  }

  public static setActiveGameTitle(title: string | null): void {
    if (this.activeGameTitle === title) return;
    this.activeGameTitle = title;
    this.emit();
  }

  public static async clear(): Promise<void> {
    await this.init();
    this.messages = [];
    this.isProcessing = false;
    this.activeChannel = undefined;
    this.emit();
    await this.persist();
  }
}
