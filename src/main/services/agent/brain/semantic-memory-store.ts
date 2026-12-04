import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type MemoryCategory = "about_player" | "relationship" | "shared_gaming";

export interface SemanticMemoryEntry {
  id: string;
  text: string;
  category: MemoryCategory;
  importance: number; // 1..5
  referenceCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface PhotoboardEntry {
  id: string;
  gameTitle?: string;
  impression: string;
  createdAt: number;
}

interface PersistedMemoryDb {
  memories: SemanticMemoryEntry[];
  photoboard: PhotoboardEntry[];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function toTermFreq(tokens: string[]): Map<string, number> {
  const freq = new Map<string, number>();
  for (const t of tokens) {
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  return freq;
}

export function cosineSimilarity(a: string, b: string): number {
  const fa = toTermFreq(tokenize(a));
  const fb = toTermFreq(tokenize(b));
  if (fa.size === 0 || fb.size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, va] of fa.entries()) {
    normA += va * va;
    const vb = fb.get(k);
    if (vb) dot += va * vb;
  }
  for (const vb of fb.values()) normB += vb * vb;
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

const DEDUP_THRESHOLD = 0.72;
const MAX_MEMORIES = 250;
const MAX_PHOTOBOARD = 60;

/**
 * Memória Semântica Local v2 (inspirada no JuiceBoxxGames/utsuwa):
 * - Categorizada (about_player, relationship, shared_gaming)
 * - Busca por similaridade de cosseno (100% local, zero latência offline)
 * - Deduplicação com reforço (referenceCount++) em vez de duplicatas
 * - Photoboard de imagens/prints analisados pela Cerberus
 */
export class SemanticMemoryStore {
  private static storePath: string | null = null;
  private static db: PersistedMemoryDb = { memories: [], photoboard: [] };
  private static loaded = false;

  public static setStorePathForTests(filePath?: string | null): void {
    this.storePath = filePath ?? null;
    this.db = { memories: [], photoboard: [] };
    this.loaded = false;
  }

  private static async resolvePath(): Promise<string> {
    if (this.storePath) return this.storePath;
    try {
      const electron = await import("electron");
      const app = electron.app || (electron.default as any)?.app;
      if (app?.getPath) {
        this.storePath = path.join(
          app.getPath("userData"),
          "brain",
          "semantic_memory.json"
        );
        return this.storePath;
      }
    } catch {}
    this.storePath = path.join(
      process.cwd(),
      ".cerberus-brain",
      "semantic_memory.json"
    );
    return this.storePath;
  }

  public static async init(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const file = await this.resolvePath();
      const raw = await fs.readFile(file, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedMemoryDb>;
      this.db = {
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        photoboard: Array.isArray(parsed.photoboard) ? parsed.photoboard : [],
      };
    } catch {}
  }

  private static async persist(): Promise<void> {
    try {
      const file = await this.resolvePath();
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(this.db, null, 2), "utf8");
    } catch {}
  }

  public static async addMemory(
    text: string,
    category: MemoryCategory = "about_player",
    importance = 3
  ): Promise<{ entry: SemanticMemoryEntry; reinforced: boolean }> {
    await this.init();
    const clean = text.trim();
    const now = Date.now();

    let bestMatch: SemanticMemoryEntry | null = null;
    let bestSim = 0;
    for (const existing of this.db.memories) {
      const sim = cosineSimilarity(existing.text, clean);
      if (sim > bestSim) {
        bestSim = sim;
        bestMatch = existing;
      }
    }

    if (bestMatch && bestSim >= DEDUP_THRESHOLD) {
      bestMatch.referenceCount += 1;
      bestMatch.updatedAt = now;
      bestMatch.importance = Math.max(bestMatch.importance, importance);
      await this.persist();
      return { entry: { ...bestMatch }, reinforced: true };
    }

    const entry: SemanticMemoryEntry = {
      id: randomUUID(),
      text: clean,
      category,
      importance: Math.max(1, Math.min(5, importance)),
      referenceCount: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.db.memories = [...this.db.memories, entry].slice(-MAX_MEMORIES);
    await this.persist();
    return { entry, reinforced: false };
  }

  public static async searchMemories(
    query: string,
    limit = 6
  ): Promise<SemanticMemoryEntry[]> {
    await this.init();
    if (this.db.memories.length === 0) return [];
    const scored = this.db.memories.map((m) => {
      const sim = cosineSimilarity(query, m.text);
      const boost = m.importance * 0.04 + Math.min(m.referenceCount, 5) * 0.02;
      return { m, score: sim + (sim > 0 ? boost : 0) };
    });
    return scored
      .filter((s) => s.score > 0.08)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => ({ ...s.m }));
  }

  public static async listMemories(
    category?: MemoryCategory
  ): Promise<SemanticMemoryEntry[]> {
    await this.init();
    const list = category
      ? this.db.memories.filter((m) => m.category === category)
      : this.db.memories;
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public static async deleteMemory(id: string): Promise<boolean> {
    await this.init();
    const before = this.db.memories.length;
    this.db.memories = this.db.memories.filter((m) => m.id !== id);
    if (this.db.memories.length !== before) {
      await this.persist();
      return true;
    }
    return false;
  }

  public static async addPhotoboardEntry(
    impression: string,
    gameTitle?: string
  ): Promise<PhotoboardEntry> {
    await this.init();
    const entry: PhotoboardEntry = {
      id: randomUUID(),
      gameTitle,
      impression: impression.trim().slice(0, 300),
      createdAt: Date.now(),
    };
    this.db.photoboard = [...this.db.photoboard, entry].slice(-MAX_PHOTOBOARD);
    await this.persist();
    return entry;
  }

  public static async listPhotoboard(): Promise<PhotoboardEntry[]> {
    await this.init();
    return [...this.db.photoboard].sort((a, b) => b.createdAt - a.createdAt);
  }
}
