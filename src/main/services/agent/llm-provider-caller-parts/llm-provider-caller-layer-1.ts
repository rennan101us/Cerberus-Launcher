export class LlmProviderCallerLayer1 {
  protected static geminiCandidateModels = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-flash-latest",
  ];

  protected static workingGeminiModel: string = "gemini-2.5-flash";

  protected static groqCandidateModels = [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
  ];

  protected static workingGroqModel: string = "llama-3.3-70b-versatile";

  protected static nvidiaCandidateModels = [
    "meta/llama-3.3-70b-instruct",
    "google/gemma-3-12b-it",
  ];

  protected static workingNvidiaModel: string = "meta/llama-3.3-70b-instruct";

  protected static cleanModelOutput(raw: string): string {
    return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  }

  public static async callGroq(
    systemPrompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    apiKey: string,
    maxTokens = 2048,
    signal?: AbortSignal
  ): Promise<string> {
    let startIndex = this.groqCandidateModels.indexOf(this.workingGroqModel);
    if (startIndex === -1) startIndex = 0;

    let lastError: any = null;
    const candidates = [
      ...this.groqCandidateModels.slice(startIndex),
      ...this.groqCandidateModels.slice(0, startIndex),
    ];

    for (const modelName of candidates) {
      signal?.throwIfAborted();
      try {
        const url = "https://api.groq.com/openai/v1/chat/completions";
        const payload = {
          model: modelName,
          messages: [
            { role: "system", content: systemPrompt },
            ...history.map((h) => ({ role: h.role, content: h.content })),
          ],
          max_tokens: maxTokens,
          temperature: 0.7,
        };

        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
        });

        if (!res.ok) {
          const errBody = await res.text();
          const err = new Error(`Groq API Error (${modelName}): ${res.status} ${errBody}`);
          (err as any).status = res.status;
          throw err;
        }

        const json = await res.json();
        const content = this.cleanModelOutput(json.choices?.[0]?.message?.content || "");
        if (content) {
          this.workingGroqModel = modelName;
          return content;
        }
      } catch (err: any) {
        lastError = err;
        if (err?.status === 429) {
          throw err;
        }
      }
    }

    if (lastError) throw lastError;
    return "";
  }

  public static async callGemini(
    userText: string,
    systemPrompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    apiKey: string,
    imageBase64?: string,
    maxTokens = 2048,
    signal?: AbortSignal
  ): Promise<string> {
    let startIndex = this.geminiCandidateModels.indexOf(this.workingGeminiModel);
    if (startIndex === -1) startIndex = 0;

    let lastError: any = null;
    const candidates = [
      ...this.geminiCandidateModels.slice(startIndex),
      ...this.geminiCandidateModels.slice(0, startIndex),
    ];

    const userParts: any[] = [{ text: userText }];
    if (imageBase64) {
      const mimeType = imageBase64.startsWith("data:")
        ? imageBase64.split(";")[0].replace("data:", "")
        : "image/png";
      const cleanData = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
      userParts.unshift({
        inlineData: {
          mimeType,
          data: cleanData,
        },
      });
    }

    for (const modelName of candidates) {
      signal?.throwIfAborted();
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
        const payload: any = {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [
            ...history.slice(0, -1).map((h) => ({
              role: h.role === "assistant" ? "model" : "user",
              parts: [{ text: h.content }],
            })),
            { role: "user", parts: userParts },
          ],
          tools: [{ google_search: {} }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature: 0.7,
          },
        };

        let res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
        });

        // Caso o modelo específico rejeite o parâmetro tools, tenta novamente sem tools
        if (!res.ok && res.status === 400) {
          delete payload.tools;
          res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
          });
        }

        if (!res.ok) {
          const errBody = await res.text();
          const err = new Error(`Gemini API Error (${modelName}): ${res.status} ${errBody}`);
          (err as any).status = res.status;
          throw err;
        }

        const json = await res.json();
        const candidate = json.candidates?.[0];
        const parts = Array.isArray(candidate?.content?.parts)
          ? candidate.content.parts
          : [];
        let reply = parts
          .filter(
            (part: { text?: unknown; thought?: boolean }) =>
              typeof part?.text === "string" && !part?.thought
          )
          .map((part: { text: string }) => part.text)
          .join("")
          .trim();

        // Adiciona citações úteis do Google Search se disponíveis
        const grounding = candidate?.groundingMetadata;
        if (reply && grounding?.groundingChunks?.length) {
          const sources: string[] = [];
          for (const chunk of grounding.groundingChunks) {
            if (chunk.web?.uri && chunk.web?.title) {
              sources.push(`[${chunk.web.title}](${chunk.web.uri})`);
            }
          }
          if (sources.length > 0) {
            const uniqueSources = Array.from(new Set(sources)).slice(0, 3);
            reply += `\n\n🔍 *Fontes no Google:* ${uniqueSources.join(" • ")}`;
          }
        }

        if (reply) {
          this.workingGeminiModel = modelName;
          return reply;
        }
      } catch (err: any) {
        lastError = err;
        if (err?.status === 429) {
          throw err;
        }
      }
    }

    if (lastError) throw lastError;
    return "";
  }
}
