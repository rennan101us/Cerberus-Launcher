import type { CerberusVoicePersona } from "@types";
import { BilingualSpeechFormatter } from "./bilingual-speech-formatter.js";

export class GeminiTtsService {
  public static getGeminiVoice(persona: CerberusVoicePersona = "jovem_adulta"): string {
    switch (persona) {
      case "adolescente":
        return "Leda";
      case "madura":
        return "Kore";
      case "jovem_adulta":
      default:
        return "Aoede";
    }
  }

  /**
   * Converte texto em fala neural ultra-humana usando os modelos de estúdio do Google Gemini
   * (mesma tecnologia e qualidade das vozes do Antigravity/Gemini Live).
   */
  public static async synthesizeSpeech(
    text: string,
    apiKey: string,
    persona: CerberusVoicePersona = "jovem_adulta"
  ): Promise<string> {
    const clean = BilingualSpeechFormatter.cleanForSpeech(text);
    if (!clean) return "";

    const sentences = BilingualSpeechFormatter.splitIntoSentences(clean);
    const spokenText = sentences.slice(0, 3).join(" ").replace(/["\\]/g, " ");

    const voiceName = this.getGeminiVoice(persona);
    const candidateModels = ["gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.0-flash-exp"];

    for (const model of candidateModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const payload = {
          contents: [
            {
              parts: [
                {
                  text: `Leia o texto a seguir com fala humana viva, expressiva, natural e sem tom robótico. Pronuncie corretamente os títulos de jogos em inglês dentro das frases em português: "${spokenText}"`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
        };

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(16000),
        });

        if (!res.ok) continue;

        const data = await res.json();
        const candidate = data.candidates?.[0];
        const part = candidate?.content?.parts?.[0];

        if (part?.inlineData?.data) {
          const rawMime = part.inlineData.mimeType || "audio/wav";
          const rawB64 = part.inlineData.data;

          if (rawMime.includes("pcm")) {
            const pcmBuffer = Buffer.from(rawB64, "base64");
            const wavBuffer = this.pcmToWav(pcmBuffer, 24000);
            return `data:audio/wav;base64,${wavBuffer.toString("base64")}`;
          }

          return `data:${rawMime};base64,${rawB64}`;
        }
      } catch {
        // Tenta próximo modelo ou falha silenciosamente para acionar fallback
      }
    }

    return "";
  }

  /**
   * Adiciona cabeçalho WAV (RIFF 44-byte) a um buffer PCM bruto de 16-bit mono 24kHz.
   */
  public static pcmToWav(
    pcmData: Buffer,
    sampleRate = 24000,
    numChannels = 1,
    bitDepth = 16
  ): Buffer {
    const byteRate = (sampleRate * numChannels * bitDepth) / 8;
    const blockAlign = (numChannels * bitDepth) / 8;
    const dataSize = pcmData.length;
    const header = Buffer.alloc(44);

    header.write("RIFF", 0);
    header.writeUInt32LE(36 + dataSize, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20); // PCM format
    header.writeUInt16LE(numChannels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitDepth, 34);
    header.write("data", 36);
    header.writeUInt32LE(dataSize, 40);

    return Buffer.concat([header, pcmData]);
  }
}
