import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import type { CerberusLanguage, CerberusVoicePersona } from "@types";
import {
  generateSecMsGecV2,
  generateMuid,
  TRUSTED_CLIENT_TOKEN,
  SEC_MS_GEC_VERSION,
} from "./edge-token.js";
import { BilingualSpeechFormatter } from "./bilingual-speech-formatter.js";

export interface EdgeTtsOptions {
  language?: CerberusLanguage;
  persona?: CerberusVoicePersona;
  pitch?: number;
  rate?: number;
}

export interface YoungFemaleVoicePreset {
  id: CerberusVoicePersona;
  label: string;
  description: string;
  voice: string;
  defaultPitch: number;
  defaultRate: number;
}

export const CERBERUS_VOICE_PRESET: YoungFemaleVoicePreset = {
  id: "vivienne_bright",
  label: "Cerberus Voice",
  description: "Cerberus Voice (Vivienne Multilingual Neural)",
  voice: "fr-FR-VivienneMultilingualNeural",
  defaultPitch: 5,
  defaultRate: 5,
};

export const CERBERUS_YOUNG_FEMALE_VOICES: YoungFemaleVoicePreset[] = [
  CERBERUS_VOICE_PRESET,
];

export class EdgeTtsService {
  private static audioCache = new Map<string, string>();
  private static prewarmedInstantClips = new Map<string, string[]>();
  private static isPrewarming = false;
  private static readonly MAX_CACHE_ITEMS = 120;

  private static readonly CORE_PREWARM_PT = [
    "Certo, irei pesquisar isso agora.",
    "Tudo bem, deixa eu pensar.",
    "Um instante, verificando as versões e fontes disponíveis.",
    "Deixa comigo, já estou checando.",
    "Só um segundo, já te digo.",
    "Ainda estou pensando, estou cruzando todas as fontes para te dar a resposta exata.",
  ];

  private static readonly CORE_PREWARM_EN = [
    "Right, let me search for that.",
    "Alright, let me think for a moment.",
    "One moment, checking the Cerberus catalogues.",
    "Still processing the live data, almost ready.",
  ];

  /**
   * Pré-aquece silenciosamente em background os clipes neurais de confirmação imediata
   * para que a Cerberus responda em < 30ms assim que o jogador terminar de falar.
   */
  public static prewarmThinkingPhrases(language: CerberusLanguage = "pt-BR"): void {
    if (this.isPrewarming) return;
    const pool = this.prewarmedInstantClips.get(language);
    if (pool && pool.length >= 3) return;

    this.isPrewarming = true;
    const phrases = language === "en-GB" ? this.CORE_PREWARM_EN : this.CORE_PREWARM_PT;

    void (async () => {
      try {
        for (const phrase of phrases) {
          const clip = await this.synthesizeSpeech(phrase, { language });
          if (clip) {
            const list = this.prewarmedInstantClips.get(language) || [];
            if (!list.includes(clip)) {
              list.push(clip);
              this.prewarmedInstantClips.set(language, list);
            }
          }
        }
      } catch {
      } finally {
        this.isPrewarming = false;
      }
    })();
  }

  public static getVoiceConfig(
    _language: CerberusLanguage = "pt-BR",
    _persona: CerberusVoicePersona = "vivienne_bright"
  ): {
    name: string;
    voice: string;
    defaultPitch: number;
    defaultRate: number;
  } {
    return {
      name: CERBERUS_VOICE_PRESET.label,
      voice: CERBERUS_VOICE_PRESET.voice,
      defaultPitch: CERBERUS_VOICE_PRESET.defaultPitch,
      defaultRate: CERBERUS_VOICE_PRESET.defaultRate,
    };
  }

  public static cleanTextForSpeech(text: string, language: CerberusLanguage = "pt-BR"): string {
    return BilingualSpeechFormatter.cleanForSpeech(text, language);
  }

  /**
   * Converte TODO o texto da resposta na voz oficial Cerberus Voice (Vivienne Multilingual Neural).
   * Não utiliza fallback para a voz padrão do macOS (say).
   */
  public static async synthesizeSpeech(
    text: string,
    options: EdgeTtsOptions = {}
  ): Promise<string> {
    const language = options.language || "pt-BR";
    const trimmedText = text.trim();
    if (!trimmedText) return "";

    const cacheKey = `${language}:${options.pitch || 0}:${options.rate || 0}:${trimmedText}`;
    if (trimmedText.length <= 180 && this.audioCache.has(cacheKey)) {
      return this.audioCache.get(cacheKey)!;
    }

    // Dispara pré-aquecimento em background na primeira chamada
    this.prewarmThinkingPhrases(language);

    const cfg = this.getVoiceConfig(language, options.persona);

    const pitchVal = cfg.defaultPitch + (options.pitch || 0);
    const rateVal = cfg.defaultRate + (options.rate || 0);
    const pitchStr = `${pitchVal >= 0 ? `+${pitchVal}` : pitchVal}Hz`;
    const rateStr = `${rateVal >= 0 ? `+${rateVal}` : rateVal}%`;

    const chunks = BilingualSpeechFormatter.splitIntoChunks(text, 1600, language);
    if (chunks.length === 0) return "";

    const audioBuffers: Buffer[] = [];
    for (const chunk of chunks) {
      const ssml = BilingualSpeechFormatter.formatBilingualSsml(
        chunk,
        cfg.voice,
        language,
        pitchStr,
        rateStr
      );
      if (!ssml) continue;

      try {
        const buf = await this.synthesizeBufferWithEdge(ssml);
        if (buf.length > 0) {
          audioBuffers.push(buf);
        }
      } catch {
        // 1 tentativa de retry na própria Cerberus Voice em caso de oscilação de rede
        try {
          const retryBuf = await this.synthesizeBufferWithEdge(ssml);
          if (retryBuf.length > 0) {
            audioBuffers.push(retryBuf);
          }
        } catch (retryErr) {
          console.warn("[Cerberus Voice] Edge Neural synthesis failed:", retryErr);
        }
      }
    }

    if (audioBuffers.length > 0) {
      const combined = Buffer.concat(audioBuffers);
      const dataUrl = `data:audio/mp3;base64,${combined.toString("base64")}`;
      if (trimmedText.length <= 160) {
        if (this.audioCache.size >= this.MAX_CACHE_ITEMS) {
          const oldestKey = this.audioCache.keys().next().value;
          if (oldestKey) this.audioCache.delete(oldestKey);
        }
        this.audioCache.set(cacheKey, dataUrl);
      }
      return dataUrl;
    }

    return "";
  }

  private static synthesizeBufferWithEdge(ssmlPayload: string): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const token = generateSecMsGecV2();
      const connId = randomUUID().replace(/-/g, "");
      const muid = generateMuid();
      const wsUrl = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connId}&Sec-MS-GEC=${encodeURIComponent(token)}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

      const requestId = randomUUID().replace(/-/g, "");
      const audioChunks: Buffer[] = [];
      let isDone = false;

      const ws = new WebSocket(wsUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
          "Accept-Encoding": "gzip, deflate, br, zstd",
          "Accept-Language": "en-US,en;q=0.9",
          Pragma: "no-cache",
          "Cache-Control": "no-cache",
          Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
          Cookie: `muid=${muid};`,
          "Sec-MS-GEC": token,
          "Sec-MS-GEC-Version": SEC_MS_GEC_VERSION,
        },
      });

      const timer = setTimeout(() => {
        if (!isDone) {
          isDone = true;
          try {
            ws.close();
          } catch {}
          reject(new Error("Edge-TTS timeout"));
        }
      }, 15000);

      ws.on("open", () => {
        const configMessage =
          `X-Timestamp:${Date.now()}\r\n` +
          `Content-Type:application/json;charset=utf-8\r\n` +
          `Path:speech.config\r\n\r\n` +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: {
                    sentenceBoundaryEnabled: "false",
                    wordBoundaryEnabled: "false",
                  },
                  outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                },
              },
            },
          });
        ws.send(configMessage);

        const ssmlMessage =
          `X-RequestId:${requestId}\r\n` +
          `Content-Type:application/ssml+xml\r\n` +
          `X-Timestamp:${Date.now()}\r\n` +
          `Path:ssml\r\n\r\n` +
          ssmlPayload;
        ws.send(ssmlMessage);
      });

      ws.on("message", (data: WebSocket.Data, isBinary: boolean) => {
        if (isBinary && Buffer.isBuffer(data)) {
          const separator = Buffer.from("Path:audio\r\n");
          const index = data.indexOf(separator);
          if (index !== -1) {
            audioChunks.push(data.subarray(index + separator.length));
          }
        } else if (typeof data === "string" || Buffer.isBuffer(data)) {
          const str = data.toString();
          if (str.includes("Path:turn.end")) {
            if (!isDone) {
              isDone = true;
              clearTimeout(timer);
              try {
                ws.close();
              } catch {}
              resolve(Buffer.concat(audioChunks));
            }
          }
        }
      });

      ws.on("error", (err) => {
        if (!isDone) {
          isDone = true;
          clearTimeout(timer);
          reject(err);
        }
      });

      ws.on("close", () => {
        if (!isDone) {
          isDone = true;
          clearTimeout(timer);
          if (audioChunks.length > 0) {
            resolve(Buffer.concat(audioChunks));
          } else {
            reject(new Error("WebSocket closed without audio data"));
          }
        }
      });
    });
  }
}
