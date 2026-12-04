import { LlmProviderCallerLayer1 } from "./llm-provider-caller-layer-1";

export class LlmProviderCallerLayer2 extends LlmProviderCallerLayer1 {
  public static async callNvidia(
    systemPrompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    apiKey: string,
    maxTokens = 2048,
    signal?: AbortSignal
  ): Promise<string> {
    let startIndex = this.nvidiaCandidateModels.indexOf(this.workingNvidiaModel);
    if (startIndex === -1) startIndex = 0;

    let lastError: any = null;
    const candidates = [
      ...this.nvidiaCandidateModels.slice(startIndex),
      ...this.nvidiaCandidateModels.slice(0, startIndex),
    ];

    for (const modelName of candidates) {
      signal?.throwIfAborted();
      try {
        const url = "https://integrate.api.nvidia.com/v1/chat/completions";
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
          const err = new Error(`NVIDIA NIM API Error (${modelName}): ${res.status} ${errBody}`);
          (err as any).status = res.status;
          throw err;
        }

        const json = await res.json();
        const content = this.cleanModelOutput(json.choices?.[0]?.message?.content || "");
        if (content) {
          this.workingNvidiaModel = modelName;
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

  public static async testApiKey(
    provider: "google" | "groq" | "nvidia",
    apiKey: string
  ): Promise<{ ok: boolean; message: string }> {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      return { ok: false, message: "A chave da API não pode estar vazia." };
    }

    try {
      if (provider === "google") {
        let lastErrText = "";
        for (const model of this.geminiCandidateModels) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${cleanKey}`;
            const res = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: "Oi" }] }],
                generationConfig: { maxOutputTokens: 8, temperature: 0 },
              }),
              signal: AbortSignal.timeout(7000),
            });
            if (res.ok) {
              this.workingGeminiModel = model;
              return { ok: true, message: `Chave do Google Gemini ativa! (${model})` };
            }
            const errBody = await res.text().catch(() => "");
            lastErrText = `${res.status}: ${errBody.slice(0, 90)}`;
            if (res.status === 401 || res.status === 403 || errBody.includes("API_KEY_INVALID")) {
              return { ok: false, message: `Chave inválida ou sem permissão (${res.status}).` };
            }
            if (res.status === 429) {
              return { ok: true, message: `Chave válida (em cooldown temporário de cota 429 no modelo ${model}).` };
            }
          } catch (e: any) {
            lastErrText = e?.message || String(e);
          }
        }
        return { ok: false, message: `Não foi possível validar no Gemini (${lastErrText || "sem resposta"}).` };
      }

      if (provider === "groq") {
        let lastErrText = "";
        for (const model of this.groqCandidateModels) {
          try {
            const url = "https://api.groq.com/openai/v1/chat/completions";
            const res = await fetch(url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${cleanKey}`,
              },
              body: JSON.stringify({
                model,
                messages: [{ role: "user", content: "Oi" }],
                max_tokens: 8,
                temperature: 0,
              }),
              signal: AbortSignal.timeout(7000),
            });
            if (res.ok) {
              this.workingGroqModel = model;
              return { ok: true, message: `Chave do Groq Cloud ativa! (${model})` };
            }
            const errBody = await res.text().catch(() => "");
            lastErrText = `${res.status}: ${errBody.slice(0, 90)}`;
            if (res.status === 401 || res.status === 403) {
              return { ok: false, message: `Chave do Groq inválida (${res.status}).` };
            }
            if (res.status === 429) {
              return { ok: true, message: "Chave do Groq válida (limite de requisições por minuto atingido)." };
            }
          } catch (e: any) {
            lastErrText = e?.message || String(e);
          }
        }
        return { ok: false, message: `Falha ao validar no Groq (${lastErrText || "sem resposta"}).` };
      }

      if (provider === "nvidia") {
        let lastErrText = "";
        for (const model of this.nvidiaCandidateModels) {
          try {
            const url = "https://integrate.api.nvidia.com/v1/chat/completions";
            const res = await fetch(url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${cleanKey}`,
              },
              body: JSON.stringify({
                model,
                messages: [{ role: "user", content: "Oi" }],
                max_tokens: 8,
                temperature: 0,
              }),
              signal: AbortSignal.timeout(7000),
            });
            if (res.ok) {
              this.workingNvidiaModel = model;
              return { ok: true, message: `Chave da NVIDIA NIM ativa! (${model})` };
            }
            const errBody = await res.text().catch(() => "");
            lastErrText = `${res.status}: ${errBody.slice(0, 90)}`;
            if (res.status === 401 || res.status === 403) {
              return { ok: false, message: `Chave NVIDIA inválida (${res.status}).` };
            }
            if (res.status === 429) {
              return { ok: true, message: "Chave NVIDIA válida (em cooldown 429)." };
            }
          } catch (e: any) {
            lastErrText = e?.message || String(e);
          }
        }
        return { ok: false, message: `Falha ao validar na NVIDIA (${lastErrText || "sem resposta"}).` };
      }

      return { ok: false, message: "Provedor desconhecido." };
    } catch (err: any) {
      return { ok: false, message: `Erro ao testar conexão: ${err?.message || String(err)}` };
    }
  }

  protected static isSilenceHallucination(text: string): boolean {
    const normalized = text.trim().toLowerCase();
    if (!normalized) return true;
    return (
      /^e\s+a[ií][.!?,]*$/i.test(normalized) ||
      /legendas pela comunidade/i.test(normalized) ||
      /amara\.org/i.test(normalized) ||
      /obrigado por assistir/i.test(normalized) ||
      /inscreva-se no canal/i.test(normalized)
    );
  }
}
