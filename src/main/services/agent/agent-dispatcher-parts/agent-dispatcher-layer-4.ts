import { LlmProviderCaller } from "../llm-provider-caller.js";
import { CerberusAgentDispatcherLayer3 } from "./agent-dispatcher-layer-3";

export class CerberusAgentDispatcherLayer4 extends CerberusAgentDispatcherLayer3 {
  protected getProviderOrder(): Array<"groq" | "google" | "nvidia"> {
    const pref = this.config.preferredProvider || "auto";
    if (pref === "groq") return ["groq", "google", "nvidia"];
    if (pref === "google") return ["google", "groq", "nvidia"];
    if (pref === "nvidia") return ["nvidia", "groq", "google"];
    return ["groq", "google", "nvidia"];
  }

  protected async dispatchToLlm(
    userText: string,
    systemPrompt: string,
    imageBase64?: string,
    isVoice = false,
    signal?: AbortSignal
  ): Promise<string> {
    const order = this.getProviderOrder();
    const maxTokens = isVoice ? 1500 : 2048;

    for (const provider of order) {
      signal?.throwIfAborted();
      const triedKeys = new Set<string>();

      if (provider === "groq") {
        let groqKey = this.keyBalancer.getAvailableGroqKey();
        while (groqKey && !triedKeys.has(groqKey)) {
          signal?.throwIfAborted();
          triedKeys.add(groqKey);
          try {
            const res = await LlmProviderCaller.callGroq(
              systemPrompt,
              this.history,
              groqKey,
              maxTokens,
              signal
            );
            if (res) {
              this.keyBalancer.reportSuccess("groq", groqKey);
              return res;
            }
          } catch (err: any) {
            if (err?.message?.includes("429") || err?.status === 429) {
              this.keyBalancer.reportRateLimit("groq", groqKey);
            }
          }
          groqKey = this.keyBalancer.getAvailableGroqKey();
        }
      } else if (provider === "google") {
        let googleKey = this.keyBalancer.getAvailableGoogleKey();
        while (googleKey && !triedKeys.has(googleKey)) {
          signal?.throwIfAborted();
          triedKeys.add(googleKey);
          try {
            const res = await LlmProviderCaller.callGemini(
              userText,
              systemPrompt,
              this.history,
              googleKey,
              imageBase64,
              maxTokens,
              signal
            );
            if (res) {
              this.keyBalancer.reportSuccess("google", googleKey);
              return res;
            }
          } catch (err: any) {
            if (err?.message?.includes("429") || err?.status === 429) {
              this.keyBalancer.reportRateLimit("google", googleKey);
            }
          }
          googleKey = this.keyBalancer.getAvailableGoogleKey();
        }
      } else if (provider === "nvidia") {
        let nvKey = this.keyBalancer.getAvailableNvidiaKey();
        while (nvKey && !triedKeys.has(nvKey)) {
          signal?.throwIfAborted();
          triedKeys.add(nvKey);
          try {
            const res = await LlmProviderCaller.callNvidia(
              systemPrompt,
              this.history,
              nvKey,
              maxTokens,
              signal
            );
            if (res) {
              this.keyBalancer.reportSuccess("nvidia", nvKey);
              return res;
            }
          } catch (err: any) {
            if (err?.message?.includes("429") || err?.status === 429) {
              this.keyBalancer.reportRateLimit("nvidia", nvKey);
            }
          }
          nvKey = this.keyBalancer.getAvailableNvidiaKey();
        }
      }
    }

    return "";
  }
}
