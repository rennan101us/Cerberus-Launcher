import { LlmProviderCallerLayer2 } from "./llm-provider-caller-parts/llm-provider-caller-layer-2";

export class LlmProviderCaller extends LlmProviderCallerLayer2 {
  public static async transcribeAudioWithGroq(
    audioBase64: string,
    language: string,
    apiKey: string
  ): Promise<string> {
    try {
      const base64Data = audioBase64.includes(",")
        ? audioBase64.split(",")[1]
        : audioBase64.replace(/^data:audio\/[^;]+;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");
      if (buffer.length < 100) return "";
      const blob = new Blob([new Uint8Array(buffer)], { type: "audio/webm" });

      const formData = new FormData();
      formData.append("file", blob, "audio.webm");
      formData.append("model", "whisper-large-v3-turbo");
      formData.append("temperature", "0");
      formData.append("language", language === "en-GB" ? "en" : "pt");

      const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: formData,
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) return "";
      const json = await res.json();
      const transcript = json.text?.trim() || "";
      if (this.isSilenceHallucination(transcript)) return "";
      return transcript;
    } catch {
      return "";
    }
  }

  public static async transcribeAudioWithGemini(
    audioBase64: string,
    language: string,
    apiKey: string
  ): Promise<string> {
    try {
      const cleanData = audioBase64.includes(",") ? audioBase64.split(",")[1] : audioBase64;
      const buffer = Buffer.from(cleanData, "base64");
      if (buffer.length < 100) return "";
      const prompt =
        language === "en-GB"
          ? "Transcribe the following spoken audio accurately into plain text. If the audio is silent or contains no speech, return empty string. Return ONLY the transcribed text."
          : "Transcreva exatamente o que foi falado no áudio a seguir em texto puro (respeitando nomes de jogos em inglês se houver). Se o áudio estiver mudo ou sem fala humana, retorne vazio. Retorne APENAS o texto falado.";

      for (const modelName of this.geminiCandidateModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { mimeType: "audio/webm", data: cleanData } },
                    { text: prompt },
                  ],
                },
              ],
              generationConfig: { maxOutputTokens: 250, temperature: 0.0 },
            }),
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) continue;
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
          if (text && !this.isSilenceHallucination(text)) return text;
        } catch {}
      }
      return "";
    } catch {
      return "";
    }
  }
}
