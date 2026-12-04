import { registerEvent } from "../../register-event";
import type { CerberusSoundwaveStatePayload } from "@types";
import { EdgeTtsService } from "@main/services/agent/voice/edge-tts-service";
import { TtsModelManager } from "@main/services/agent/voice/tts-model-manager";
import { SoundwaveWindowService } from "@main/services/agent/voice/soundwave-window-service";
import { PipWindowService } from "@main/services/pip/pip-window-service";
import { WindowManager } from "@main/services/window-manager";
import { getAgentDispatcher } from "./index-part-1";

registerEvent(
  "agent:synthesize-speech",
  async (
    _event,
    text: string,
    options?: {
      language?: "pt-BR" | "en-GB";
      persona?: import("@types").CerberusVoicePersona;
      engine?: "gemini" | "edge" | "kokoro" | "piper";
      pitch?: number;
      rate?: number;
    }
  ) => {
    const agent = await getAgentDispatcher();
    const cfg = agent.getConfig();
    const persona = options?.persona || cfg.voicePersona || "emma_cheerful";
    const language = options?.language || cfg.language || "pt-BR";

    // Motor neural multilíngue gratuito e rápido (Edge Neural TTS) com fallback nativo Mac say
    return EdgeTtsService.synthesizeSpeech(text, {
      language,
      persona,
      pitch: options?.pitch ?? cfg.voicePitch,
      rate: options?.rate ?? cfg.voiceRate,
    });
  }
);

registerEvent(
  "agent:test-api-key",
  async (_event, provider: "google" | "groq" | "nvidia", apiKey: string) => {
    const { LlmProviderCaller } = await import("@main/services/agent/llm-provider-caller");
    return LlmProviderCaller.testApiKey(provider, apiKey);
  }
);

registerEvent("agent:check-tts-engines", async () => {
  return TtsModelManager.checkInstalled();
});

registerEvent(
  "agent:download-tts-engine",
  async (_event, engine: "kokoro" | "piper") => {
    return TtsModelManager.installEngine(engine);
  }
);

registerEvent(
  "agent:delete-tts-engine",
  async (_event, engine: "kokoro" | "piper") => {
    return TtsModelManager.removeEngine(engine);
  }
);

registerEvent(
  "agent:open-pip-video",
  async (_event, youtubeId: string, title?: string, startSec?: number) => {
    await PipWindowService.openVideo(youtubeId, title, startSec);
    return true;
  }
);

registerEvent("agent:close-pip-video", async () => {
  PipWindowService.close();
  return true;
});

registerEvent(
  "agent:soundwave-state",
  async (_event, payload: CerberusSoundwaveStatePayload) => {
    await SoundwaveWindowService.updateState(payload);
    return true;
  }
);

registerEvent(
  "agent:set-chat-floating-mode",
  async (_event, enabled: boolean) => {
    WindowManager.setChatWindowFloatingMode(Boolean(enabled));
    return true;
  }
);

registerEvent("agent:is-chat-window-open", async () => {
  return WindowManager.isChatWindowOpen();
});
