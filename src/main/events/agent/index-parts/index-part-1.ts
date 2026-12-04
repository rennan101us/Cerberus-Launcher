import { globalShortcut, systemPreferences } from "electron";
import { registerEvent } from "../../register-event";
import { db, levelKeys } from "@main/level";
import type { CerberusAgentConfig, CerberusSendMessagePayload } from "@types";
import { CerberusAgentDispatcher } from "@main/services/agent/agent-dispatcher";
import { CompanionSessionStore } from "@main/services/agent/companion-session-store";
import { captureActiveGameScreen, hasVisualScreenIntent } from "@main/services/agent/voice/screen-capture-helper";
import { EdgeTtsService } from "@main/services/agent/voice/edge-tts-service";
import { CerberusYouTubeAdBlocker } from "@main/services/pip/youtube-adblock";
import { WindowManager } from "@main/services/window-manager";
import { SoundwaveWindowService } from "@main/services/agent/voice/soundwave-window-service";

export const DEFAULT_CONFIG: CerberusAgentConfig = {
  googleApiKeys: [],
  groqApiKeys: [],
  nvidiaApiKeys: [],
  preferredProvider: "auto",
  language: "pt-BR",
  voiceEnabled: true,
  voicePitch: 0,
  voiceRate: 0,
  ttsEngine: "edge",
  voicePersona: "vivienne_bright",
  globalHotkeyEnabled: true,
  hotkeySequence: "CommandOrControl+Alt+C",
  soundwaveAnimationsEnabled: true,
  soundwaveMouseAudioEnabled: true,
  soundwaveToastVoiceEnabled: true,
  soundwaveStartWithApp: true,
  splashVoiceEnabled: true,
};

export let dispatcher: CerberusAgentDispatcher | null = null;

export function registerAgentShortcut(hotkey: string): void {
  try {
    globalShortcut.unregister(hotkey);
  } catch {}
  try {
    globalShortcut.register(hotkey, () => {
      // Dispara diretamente a Conversa por Voz sem abrir a janela do chat
      if (WindowManager.isChatWindowOpen()) WindowManager.sendToChatWindow("agent:wake-shortcut");
      else WindowManager.sendToFirstLoadedWindow("agent:wake-shortcut");
    });
  } catch {}
}

export async function getAgentDispatcher(): Promise<CerberusAgentDispatcher> {
  if (!dispatcher) {
    let savedConfig: CerberusAgentConfig | null = null;
    try {
      savedConfig = await db.get<string, CerberusAgentConfig | null>(
        levelKeys.cerberusAgentConfig,
        { valueEncoding: "json" }
      );
    } catch {}

    const config = savedConfig
      ? {
          ...DEFAULT_CONFIG,
          ...savedConfig,
          groqApiKeys:
            savedConfig.groqApiKeys ||
            (savedConfig.groqApiKey ? [savedConfig.groqApiKey] : []),
          hotkeySequence:
            savedConfig.hotkeySequence === "CommandOrControl+Shift+C"
              ? "CommandOrControl+Alt+C"
              : (savedConfig.hotkeySequence || "CommandOrControl+Alt+C"),
        }
      : DEFAULT_CONFIG;

    dispatcher = new CerberusAgentDispatcher(config);
    CerberusYouTubeAdBlocker.attachToSession();
    EdgeTtsService.prewarmThinkingPhrases(config.language);

    if (config.globalHotkeyEnabled && config.hotkeySequence) {
      registerAgentShortcut(config.hotkeySequence);
    }
  }
  return dispatcher;
}

registerEvent("agent:get-config", async () => {
  const agent = await getAgentDispatcher();
  return agent.getConfig();
});

registerEvent(
  "agent:update-config",
  async (_event, newConfig: Partial<CerberusAgentConfig>) => {
    const agent = await getAgentDispatcher();
    agent.updateConfig(newConfig);
    const updated = agent.getConfig();

    await db.put(levelKeys.cerberusAgentConfig, updated, {
      valueEncoding: "json",
    });

    if (updated.globalHotkeyEnabled && updated.hotkeySequence) {
      registerAgentShortcut(updated.hotkeySequence);
    }

    try {
      WindowManager.sendToAppWindows("agent:config-updated", updated);
      WindowManager.sendToChatWindow("agent:config-updated", updated);
      SoundwaveWindowService.syncSoundwaveSettings(updated);
    } catch {}

    return updated;
  }
);

export let hasClaimedStartupSplashAudio = false;

registerEvent("app:claim-startup-splash-audio", async (event) => {
  if (hasClaimedStartupSplashAudio) return false;
  try {
    const agent = await getAgentDispatcher();
    if (agent.getConfig().splashVoiceEnabled === false) {
      return false;
    }
  } catch {
    // Ignore
  }
  // Do not let hidden mainWindow (opacity 0 in Big Picture launch) claim audio
  try {
    const { BrowserWindow } = await import("electron");
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    if (senderWin && !senderWin.isDestroyed() && senderWin.getOpacity() === 0) {
      return false;
    }
  } catch {
    // Ignore
  }
  hasClaimedStartupSplashAudio = true;
  return true;
});

registerEvent("agent:trigger-wake-shortcut", async () => {
  try {
    WindowManager.sendToAppWindows("agent:wake-shortcut");
    WindowManager.sendToChatWindow("agent:wake-shortcut");
  } catch {}
});

registerEvent("agent:ensure-mic-permission", async () => {
  if (process.platform === "darwin") {
    try {
      const status = systemPreferences.getMediaAccessStatus("microphone");
      if (status === "granted") return true;
      return await systemPreferences.askForMediaAccess("microphone");
    } catch {
      return false;
    }
  }
  return true;
});

export let sessionBroadcastAttached = false;

export function ensureSessionBroadcast(): void {
  if (sessionBroadcastAttached) return;
  sessionBroadcastAttached = true;
  CompanionSessionStore.subscribe((snapshot) => {
    try {
      WindowManager.sendToAppWindows("agent:session-updated", snapshot);
      WindowManager.sendToChatWindow("agent:session-updated", snapshot);
    } catch {}
  });
}

registerEvent("agent:get-session", async () => {
  ensureSessionBroadcast();
  await CompanionSessionStore.init();
  return CompanionSessionStore.getSnapshot();
});

registerEvent(
  "agent:capture-active-game-screen",
  async (_event, preferredGameTitle?: string) => {
    const activeTitle =
      preferredGameTitle ||
      CompanionSessionStore.getSnapshot().activeGameTitle ||
      undefined;
    return captureActiveGameScreen(activeTitle);
  }
);

registerEvent(
  "agent:send-message",
  async (_event, payload: CerberusSendMessagePayload) => {
    ensureSessionBroadcast();
    await CompanionSessionStore.init();
    const agent = await getAgentDispatcher();
    const channel =
      payload.channel ||
      (payload.isVoice && payload.chatWindowClosed ? "soundwave" : "chat");

    let effectivePayload: CerberusSendMessagePayload = {
      ...payload,
      channel,
      currentGameTitle:
        payload.currentGameTitle ||
        CompanionSessionStore.getSnapshot().activeGameTitle ||
        undefined,
    };

    if (
      !effectivePayload.imageBase64 &&
      (effectivePayload.captureScreenOnVisualIntent || channel === "soundwave") &&
      hasVisualScreenIntent(effectivePayload.message || "")
    ) {
      const captured = await captureActiveGameScreen(
        effectivePayload.currentGameTitle
      );
      if (captured) {
        effectivePayload = { ...effectivePayload, imageBase64: captured };
      }
    }

    const trimmedMsg = (effectivePayload.message || "").trim();
    if (trimmedMsg || effectivePayload.imageBase64) {
      await CompanionSessionStore.appendUserMessage({
        content: trimmedMsg || "[Imagem enviada para análise]",
        channel,
        imageUrl: effectivePayload.imageBase64,
      });
    }

    CompanionSessionStore.setProcessing(true, channel);
    try {
      const reply = await agent.sendMessage(effectivePayload);
      if (!trimmedMsg && reply.userTranscript) {
        await CompanionSessionStore.appendUserMessage({
          content: reply.userTranscript,
          channel,
          imageUrl: effectivePayload.imageBase64,
        });
      }
      if (
        reply &&
        (reply.content?.trim() ||
          (reply.actionCards && reply.actionCards.length > 0) ||
          reply.prepareTask)
      ) {
        await CompanionSessionStore.appendAssistantMessage(reply, channel);
      }
      return reply;
    } finally {
      CompanionSessionStore.setProcessing(false);
    }
  }
);
