import { ipcRenderer } from "electron";
import type {
  CerberusAgentConfig,
  CerberusAgentMessage,
  CerberusSendMessagePayload,
  CerberusSessionSnapshot,
  CerberusSoundwaveStatePayload,
  CerberusVoicePersona,
  PrepareGameTaskAction,
  PrepareGameTaskView,
} from "@types";

export const agentApi = {
  stopAgentRequest: (id: string) => ipcRenderer.invoke("agent:stop-request", id) as Promise<boolean>,
  clearAgentChat: () => ipcRenderer.invoke("agent:clear-chat") as Promise<void>,
  getAgentSession: () =>
    ipcRenderer.invoke("agent:get-session") as Promise<CerberusSessionSnapshot>,
  onAgentSessionUpdated: (callback: (snapshot: CerberusSessionSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: CerberusSessionSnapshot) =>
      callback(snapshot);
    ipcRenderer.on("agent:session-updated", listener);
    return () => ipcRenderer.removeListener("agent:session-updated", listener);
  },
  captureActiveGameScreen: (gameTitle?: string) =>
    ipcRenderer.invoke("agent:capture-active-game-screen", gameTitle) as Promise<string | null>,
  getPrepareGameTask: (taskId: string) =>
    ipcRenderer.invoke("agent:get-prepare-task", taskId) as Promise<PrepareGameTaskView | undefined>,

  listPrepareGameTasks: () =>
    ipcRenderer.invoke("agent:list-prepare-tasks") as Promise<PrepareGameTaskView[]>,

  actOnPrepareGameTask: (action: PrepareGameTaskAction) =>
    ipcRenderer.invoke("agent:prepare-task-action", action) as Promise<PrepareGameTaskView>,

  onPrepareGameTaskUpdated: (callback: (task: PrepareGameTaskView) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, task: PrepareGameTaskView) => callback(task);
    ipcRenderer.on("agent:prepare-task-updated", listener);
    return () => ipcRenderer.removeListener("agent:prepare-task-updated", listener);
  },

  getAgentConfig: () =>
    ipcRenderer.invoke("agent:get-config") as Promise<CerberusAgentConfig>,

  updateAgentConfig: (newConfig: Partial<CerberusAgentConfig>) =>
    ipcRenderer.invoke(
      "agent:update-config",
      newConfig
    ) as Promise<CerberusAgentConfig>,

  ensureMicPermission: () =>
    ipcRenderer.invoke("agent:ensure-mic-permission") as Promise<boolean>,

  sendAgentMessage: (payload: CerberusSendMessagePayload) =>
    ipcRenderer.invoke(
      "agent:send-message",
      payload
    ) as Promise<CerberusAgentMessage>,

  synthesizeSpeech: (
    text: string,
    options?: {
      language?: "pt-BR" | "en-GB";
      persona?: CerberusVoicePersona;
      engine?: "gemini" | "edge" | "kokoro" | "piper";
      pitch?: number;
      rate?: number;
    }
  ) =>
    ipcRenderer.invoke(
      "agent:synthesize-speech",
      text,
      options
    ) as Promise<string>,

  synthesizeAgentSpeech: (
    text: string,
    options?: {
      language?: "pt-BR" | "en-GB";
      persona?: CerberusVoicePersona;
      engine?: "gemini" | "edge" | "kokoro" | "piper";
      pitch?: number;
      rate?: number;
    }
  ) =>
    ipcRenderer.invoke(
      "agent:synthesize-speech",
      text,
      options
    ) as Promise<string>,

  testApiKey: (provider: "google" | "groq" | "nvidia", apiKey: string) =>
    ipcRenderer.invoke(
      "agent:test-api-key",
      provider,
      apiKey
    ) as Promise<{ ok: boolean; message: string }>,

  checkTtsEngines: () =>
    ipcRenderer.invoke("agent:check-tts-engines") as Promise<{
      kokoro: boolean;
      piper: boolean;
    }>,

  downloadTtsEngine: (engine: "kokoro" | "piper") =>
    ipcRenderer.invoke("agent:download-tts-engine", engine) as Promise<{
      ok: boolean;
      message: string;
    }>,

  deleteTtsEngine: (engine: "kokoro" | "piper") =>
    ipcRenderer.invoke("agent:delete-tts-engine", engine) as Promise<{
      ok: boolean;
      message: string;
    }>,

  executeAgentAction: (action: string, payload?: any) =>
    ipcRenderer.invoke("agent:execute-action", action, payload) as Promise<{
      ok: boolean;
      message?: string;
    }>,

  claimStartupSplashAudio: () =>
    ipcRenderer.invoke("app:claim-startup-splash-audio") as Promise<boolean>,

  triggerAgentWakeShortcut: () =>
    ipcRenderer.invoke("agent:trigger-wake-shortcut") as Promise<void>,

  onAgentWakeShortcut: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("agent:wake-shortcut", handler);
    return () => {
      ipcRenderer.removeListener("agent:wake-shortcut", handler);
    };
  },

  onAgentConfigUpdated: (callback: (config: CerberusAgentConfig) => void) => {
    const handler = (_event: any, cfg: CerberusAgentConfig) => callback(cfg);
    ipcRenderer.on("agent:config-updated", handler);
    return () => {
      ipcRenderer.removeListener("agent:config-updated", handler);
    };
  },

  onAgentProactiveSpeech: (
    callback: (payload: { text: string; id?: string }) => void
  ) => {
    const handler = (
      _event: any,
      payload: { text: string; id?: string }
    ) => callback(payload);
    ipcRenderer.on("agent:proactive-speech", handler);
    return () => {
      ipcRenderer.removeListener("agent:proactive-speech", handler);
    };
  },

  openPipVideo: (youtubeId: string, title?: string, startSec?: number) =>
    ipcRenderer.invoke("agent:open-pip-video", youtubeId, title, startSec) as Promise<boolean>,

  closePipVideo: () =>
    ipcRenderer.invoke("agent:close-pip-video") as Promise<boolean>,

  updateSoundwaveState: (payload: CerberusSoundwaveStatePayload) =>
    ipcRenderer.invoke("agent:soundwave-state", payload) as Promise<boolean>,

  onAgentSoundwaveClosed: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("agent:soundwave-closed", handler);
    return () => {
      ipcRenderer.removeListener("agent:soundwave-closed", handler);
    };
  },

  setChatFloatingMode: (enabled: boolean) =>
    ipcRenderer.invoke("agent:set-chat-floating-mode", enabled) as Promise<boolean>,

  isChatWindowOpen: () =>
    ipcRenderer.invoke("agent:is-chat-window-open") as Promise<boolean>,
};
