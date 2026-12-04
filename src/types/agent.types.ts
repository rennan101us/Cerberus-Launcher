export type CerberusLanguage = "pt-BR" | "en-GB";

export type CerberusPreferredProvider = "auto" | "groq" | "google" | "nvidia";

export type CerberusTtsEngine = "gemini" | "edge" | "kokoro" | "piper";
export type CerberusVoicePersona =
  | "emma_cheerful"
  | "ava_expressive"
  | "thalita_energetic"
  | "thalita_natural"
  | "seraphina_cute"
  | "vivienne_bright"
  | "francisca_sweet"
  | "adolescente"
  | "jovem_adulta"
  | "madura";

export interface CerberusAgentConfig {
  googleApiKeys: string[];
  groqApiKeys: string[];
  groqApiKey?: string;
  nvidiaApiKeys?: string[];
  elevenLabsApiKey?: string;
  preferredProvider?: CerberusPreferredProvider;
  language: CerberusLanguage;
  voiceEnabled: boolean;
  voicePitch?: number; // e.g. -5 (-50 to +50)
  voiceRate?: number; // e.g. -4 (-50 to +50)
  ttsEngine?: CerberusTtsEngine;
  voicePersona?: CerberusVoicePersona;
  installedLocalEngines?: {
    kokoro?: boolean;
    piper?: boolean;
  };
  globalHotkeyEnabled: boolean;
  hotkeySequence?: string; // e.g. "CommandOrControl+Alt+C"
  gamepadHotkey?: string; // e.g. "Gamepad:Button10" (simultaneous controller PTT)
  microphoneDeviceId?: string;
  microphoneSensitivity?: number;
  voiceVolumeBoost?: number;
  soundwaveAnimationsEnabled?: boolean;
  soundwaveMouseAudioEnabled?: boolean;
  soundwaveToastVoiceEnabled?: boolean;
  soundwaveStartWithApp?: boolean;
  splashVoiceEnabled?: boolean;
}

export type CerberusActionCardType =
  | "download"
  | "youtube"
  | "system"
  | "walkthrough"
  | "game-action"
  | "library-status"
  | "crossover-config"
  | "controller-preset";

export interface CerberusActionCard {
  type: CerberusActionCardType;
  title: string;
  data: {
    gameId?: string;
    gameTitle?: string;
    shop?: string;
    downloadUrl?: string;
    youtubeId?: string;
    youtubeUrl?: string;
    thumbnailUrl?: string;
    description?: string;
    progress?: number;
    status?: string;
    actionName?: string;
    actionPayload?: Record<string, any>;
    url?: string;
  };
}

export type CerberusInteractionChannel =
  | "soundwave"
  | "chat"
  | "mini-chat"
  | "floating-chat";

export type CerberusCompanionMood =
  | "neutral"
  | "happy"
  | "playful"
  | "smug"
  | "affectionate"
  | "curious"
  | "impressed"
  | "annoyed";

export interface CerberusAgentMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
  channel?: CerberusInteractionChannel;
  audioBase64?: string;
  imageUrl?: string;
  actionCards?: CerberusActionCard[];
  prepareTask?: PrepareGameTaskView;
  autoOpenPipVideoId?: string;
  userTranscript?: string;
  mood?: CerberusCompanionMood;
}

export interface CerberusSessionSnapshot {
  version: number;
  messages: CerberusAgentMessage[];
  isProcessing: boolean;
  activeChannel?: CerberusInteractionChannel;
  mood: CerberusCompanionMood;
  activeGameTitle?: string | null;
  updatedAt: number;
}

export interface CerberusSendMessagePayload {
  requestId?: string;
  message: string;
  channel?: CerberusInteractionChannel;
  audioBase64?: string;
  imageBase64?: string;
  isVoice?: boolean;
  chatWindowClosed?: boolean;
  captureScreenOnVisualIntent?: boolean;
  currentGameId?: string;
  currentGameTitle?: string;
}

export type CerberusSoundwaveMode = "idle" | "listening" | "thinking" | "speaking" | "hidden";

export interface CerberusSoundwaveAnnouncement {
  id: string;
  title: string;
  description?: string;
  variant?: "success" | "error" | "warning" | "info";
  durationMs?: number;
  priority?: number;
  kind?: "default" | "achievement" | "download" | "voice";
  iconUrl?: string;
}

export interface CerberusSoundwaveStatePayload {
  mode: CerberusSoundwaveMode;
  mood?: CerberusCompanionMood;
  accentColor?: string;
  level?: number;
  avoidRightOffset?: number;
  unreadCount?: number;
  announcement?: CerberusSoundwaveAnnouncement | null;
}

export type PrepareGameState =
  | "awaiting_choice"
  | "awaiting_confirmation"
  | "enqueueing"
  | "downloading"
  | "waiting_for_game_exit"
  | "preparing"
  | "verifying"
  | "ready"
  | "needs_action"
  | "failed"
  | "cancelled";

export interface PrepareGameChoice {
  id: string;
  title: string;
  detail?: string;
  installed: boolean;
}

export interface PrepareGameSource {
  id: string;
  label: string;
  size: string | null;
}

export interface PrepareGameTaskView {
  id: string;
  title: string;
  state: PrepareGameState;
  revision: number;
  choices?: PrepareGameChoice[];
  sources?: PrepareGameSource[];
  approvalId?: string;
  reason?: "no_match" | "source_changed" | "manual" | "download" | "extraction" | "interrupted" | "library";
  ownsDownload?: boolean;
}

export type PrepareGameTaskAction =
  | { type: "select"; taskId: string; gameId: string }
  | { type: "confirm"; taskId: string; sourceId: string; approvalId: string }
  | { type: "continue" | "cancel" | "retry" | "play" | "downloads" | "library"; taskId: string };
