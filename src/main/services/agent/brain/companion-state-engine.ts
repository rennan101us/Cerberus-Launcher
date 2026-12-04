import fs from "node:fs/promises";
import path from "node:path";
import type { CerberusCompanionMood } from "@types";
import { CompanionSessionStore } from "../companion-session-store.js";

export interface CompanionState {
  mood: CerberusCompanionMood;
  moodIntensity: number; // 0..1
  affinity: number; // 0..100
  comfort: number; // 0..100
  totalTurns: number;
  lastInteractionAt: number;
}

const DEFAULT_STATE: CompanionState = {
  mood: "neutral",
  moodIntensity: 0.4,
  affinity: 35,
  comfort: 45,
  totalTurns: 0,
  lastInteractionAt: Date.now(),
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * "The App is the Game Master" (inspirado no JuiceBoxxGames/utsuwa):
 * todo o estado emocional, afinidade e conforto da Cerberus vive no Main Process.
 * O LLM pode sugerir nudges limitados, mas o app aplica bounds e decaimento.
 */
export class CompanionStateEngine {
  private static statePath: string | null = null;
  private static state: CompanionState = { ...DEFAULT_STATE };
  private static loaded = false;

  public static setStatePathForTests(filePath?: string | null): void {
    this.statePath = filePath ?? null;
    this.state = { ...DEFAULT_STATE, lastInteractionAt: Date.now() };
    this.loaded = false;
  }

  private static async resolvePath(): Promise<string> {
    if (this.statePath) return this.statePath;
    try {
      const electron = await import("electron");
      const app = electron.app || (electron.default as any)?.app;
      if (app?.getPath) {
        this.statePath = path.join(
          app.getPath("userData"),
          "brain",
          "companion_state.json"
        );
        return this.statePath;
      }
    } catch {}
    this.statePath = path.join(
      process.cwd(),
      ".cerberus-brain",
      "companion_state.json"
    );
    return this.statePath;
  }

  public static async init(): Promise<CompanionState> {
    if (this.loaded) return { ...this.state };
    this.loaded = true;
    try {
      const file = await this.resolvePath();
      const raw = await fs.readFile(file, "utf8");
      const parsed = JSON.parse(raw) as Partial<CompanionState>;
      this.state = {
        ...DEFAULT_STATE,
        ...parsed,
        affinity: clamp(Number(parsed.affinity ?? DEFAULT_STATE.affinity), 0, 100),
        comfort: clamp(Number(parsed.comfort ?? DEFAULT_STATE.comfort), 0, 100),
        moodIntensity: clamp(
          Number(parsed.moodIntensity ?? DEFAULT_STATE.moodIntensity),
          0,
          1
        ),
      };
      // Decaimento suave se ficou mais de 48h ausente
      const hoursAway = (Date.now() - this.state.lastInteractionAt) / 3_600_000;
      if (hoursAway > 48) {
        this.state.mood = "neutral";
        this.state.moodIntensity = 0.35;
      }
    } catch {}
    return { ...this.state };
  }

  private static async save(): Promise<void> {
    try {
      const file = await this.resolvePath();
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(this.state, null, 2), "utf8");
    } catch {}
  }

  public static async getState(): Promise<CompanionState> {
    return this.init();
  }

  public static async applyTurnUpdate(input: {
    userText: string;
    suggestedMood?: CerberusCompanionMood;
    affinityDelta?: number;
    comfortDelta?: number;
  }): Promise<CompanionState> {
    await this.init();
    const text = input.userText.trim();
    let mood: CerberusCompanionMood = this.state.mood;
    let intensity = this.state.moodIntensity;
    let dAffinity = clamp(input.affinityDelta ?? 0, -4, 4);
    let dComfort = clamp(input.comfortDelta ?? 0, -4, 4);

    if (/\b(obrigad[oa]|valeu|incr[íi]vel|perfeit[oa]|genial|mandou\s+bem|amei|adoro\s+voc[êe])\b/i.test(text)) {
      mood = "happy";
      intensity = 0.7;
      dAffinity += 2;
      dComfort += 2;
    } else if (/\b(linda|gata|maravilhosa|flert|beijo|namor|gosto\s+de\s+voc[êe]|apaixon)\b/i.test(text)) {
      mood = this.state.affinity >= 45 ? "affectionate" : "playful";
      intensity = 0.75;
      dAffinity += 3;
      dComfort += 1;
    } else if (/\b(burra|in[úu]til|idiota|cala\s+a\s+boca|chata)\b/i.test(text)) {
      mood = "annoyed";
      intensity = 0.8;
      dAffinity -= 3;
      dComfort -= 2;
    } else if (/\b(conquista|trof[ée]u|zerei|derrotei|matei\s+o\s+chefe|passei\s+da\s+fase)\b/i.test(text)) {
      mood = "impressed";
      intensity = 0.75;
      dAffinity += 2;
    } else if (text.includes("?")) {
      mood = "curious";
      intensity = 0.5;
      dComfort += 1;
    }

    if (input.suggestedMood) {
      mood = input.suggestedMood;
    }

    this.state = {
      mood,
      moodIntensity: clamp(intensity, 0.2, 1),
      affinity: clamp(this.state.affinity + dAffinity, 0, 100),
      comfort: clamp(this.state.comfort + dComfort, 0, 100),
      totalTurns: this.state.totalTurns + 1,
      lastInteractionAt: Date.now(),
    };

    CompanionSessionStore.setMood(this.state.mood);
    await this.save();
    return { ...this.state };
  }

  public static async buildStatePromptBlock(): Promise<string> {
    const s = await this.init();
    const flirtGuidance =
      s.affinity >= 65
        ? "Afinidade alta: pode flertar com charme gótico confiante e cumplicidade afiada quando o momento pedir."
        : s.affinity >= 40
          ? "Afinidade crescente: flerte sutil e espirituoso quando o jogador puxar o assunto."
          : "Afinidade inicial: tom elegante, espirituoso e levemente provocador.";

    return [
      "### ESTADO EMOCIONAL DA CERBERUS (CONTROLADO PELO APP):",
      `- Humor atual: **${s.mood}** (intensidade ${(s.moodIntensity * 100).toFixed(0)}%)`,
      `- Afinidade: ${s.affinity}/100 | Conforto: ${s.comfort}/100 | Interações: ${s.totalTurns}`,
      `- Diretriz relacional: ${flirtGuidance}`,
    ].join("\n");
  }
}
