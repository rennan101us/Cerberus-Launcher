import fs from "node:fs";
import path from "node:path";
import type { BrowserWindow as BrowserWindowType } from "electron";
import type { CerberusSoundwaveMode, LauncherHighlightThemeId, UserPreferences } from "@types";
import cerberusPicAsset from "@resources/cerberus-neutral-idle-motion.svg?asset";
import cerberusTalkAsset from "@resources/cerberus-talk-idle.svg?asset";
import cerberusAttentionAsset from "@resources/cerberus-attention-idle.svg?asset";
import cerberusHappyAsset from "@resources/cerberus-happy-idle.svg?asset";
import cerberusPoutAsset from "@resources/cerberus-pout-idle.svg?asset";
import cerberusHeadPatAsset from "@resources/cerberus-head-pat.svg?asset";
import { SoundwaveBubbleHelper } from "../soundwave-bubble-helper";
import { HIGHLIGHT_THEME_HEX_MAP } from "./soundwave-window-service-shared";

export class SoundwaveWindowServiceLayer1 {
  protected static win: BrowserWindowType | null = null;

  protected static currentMode: CerberusSoundwaveMode = "hidden";

  protected static currentAccent = "#16b195";

  protected static isReady = false;

  protected static avatarSent = false;

  protected static pendingToastAttentionUntil = 0;

  protected static dbAccentLoaded = false;

  protected static currentScale = 1.75;

  protected static isUserMinimized = false;

  protected static savedXBeforeDodge: number | null = null;

  protected static isProgrammaticMove = false;

  protected static lastAvoidRightOffset = 0;

  protected static dragOriginBounds: { x: number; y: number; width: number; height: number } | null = null;

  protected static dragOriginMouse: { x: number; y: number } | null = null;

  protected static dragPollTimer: ReturnType<typeof setInterval> | null = null;

  protected static cachedAvatarUris: Partial<Record<string, string>> = {};

  protected static persistTimer: ReturnType<typeof setTimeout> | null = null;

  protected static soundwaveSettings = {
    animationsEnabled: true,
    mouseAudioEnabled: true,
    toastVoiceEnabled: true,
  };

  public static syncSoundwaveSettings(config?: {
    soundwaveAnimationsEnabled?: boolean;
    soundwaveMouseAudioEnabled?: boolean;
    soundwaveToastVoiceEnabled?: boolean;
  }): void {
    if (!config) return;
    this.soundwaveSettings = {
      animationsEnabled: config.soundwaveAnimationsEnabled !== false,
      mouseAudioEnabled: config.soundwaveMouseAudioEnabled !== false,
      toastVoiceEnabled: config.soundwaveToastVoiceEnabled !== false,
    };
    if (this.win && !this.win.isDestroyed() && this.isReady) {
      const json = JSON.stringify(this.soundwaveSettings);
      void this.win.webContents
        .executeJavaScript(`window.__setSoundwaveSettings && window.__setSoundwaveSettings(${json});`)
        .catch(() => {});
    }
  }

  protected static stopDragLoop(): void {
    if (this.dragPollTimer) {
      clearInterval(this.dragPollTimer);
      this.dragPollTimer = null;
    }
    this.dragOriginBounds = null;
    this.dragOriginMouse = null;
  }

  protected static async clampPositionToWorkArea(
    x: number,
    y: number,
    width: number,
    height: number
  ): Promise<{ x: number; y: number }> {
    try {
      const { screen } = await import("electron");
      const disp =
        screen.getDisplayNearestPoint({
          x: Math.round(x + width / 2),
          y: Math.round(y + height / 2),
        }) ?? screen.getPrimaryDisplay();
      const area = disp.workArea;
      const clampedX = Math.max(
        area.x,
        Math.min(area.x + area.width - width, Math.round(x))
      );
      const clampedY = Math.max(
        area.y,
        Math.min(area.y + area.height - height, Math.round(y))
      );
      return { x: clampedX, y: clampedY };
    } catch {
      return { x: Math.round(x), y: Math.round(y) };
    }
  }

  public static async syncUnreadNotifications(): Promise<void> {
    try {
      const { LocalNotificationManager } = await import(
        "@main/services/notifications/local-notifications"
      );
      const count = await LocalNotificationManager.getUnreadCount();
      if (this.win && !this.win.isDestroyed() && this.isReady) {
        void this.win.webContents
          .executeJavaScript(
            `window.__setUnreadCount && window.__setUnreadCount(${count});`
          )
          .catch(() => {});
      }
      if (SoundwaveBubbleHelper.isNotificationsOpen()) {
        await SoundwaveBubbleHelper.refreshNotifications();
      }
    } catch {}
  }

  public static resolveHighlightHexFromPreferences(
    prefs?: Partial<UserPreferences> | null
  ): string {
    const themeId: LauncherHighlightThemeId = prefs?.highlightTheme || "cerberus";
    if (themeId === "custom" && prefs?.customHighlightColor) {
      return prefs.customHighlightColor.trim();
    }
    return HIGHLIGHT_THEME_HEX_MAP[themeId] || "#16b195";
  }

  public static syncAccentFromPreferences(
    prefs?: Partial<UserPreferences> | null
  ): void {
    const nextAccent = this.resolveHighlightHexFromPreferences(prefs);
    this.currentAccent = nextAccent;
    this.dbAccentLoaded = true;
    if (this.win && !this.win.isDestroyed() && this.isReady) {
      const json = JSON.stringify({ accentColor: nextAccent });
      void this.win.webContents
        .executeJavaScript(`window.__updateSoundwave && window.__updateSoundwave(${json});`)
        .catch(() => {});
    }
  }

  protected static async syncAccentFromDb(): Promise<void> {
    try {
      const level = await import("@main/level").catch(() => null);
      if (level?.db && level?.levelKeys?.userPreferences) {
        const prefs = await level.db
          .get<string, UserPreferences | null>(level.levelKeys.userPreferences, {
            valueEncoding: "json",
          })
          .catch(() => null);
        if (prefs) {
          this.currentAccent = this.resolveHighlightHexFromPreferences(prefs);
        }
      }
    } catch {}
  }

  protected static async getAvatarDataUriForMode(mode: string): Promise<string> {
    if (this.cachedAvatarUris[mode]) return this.cachedAvatarUris[mode]!;

    let appPath = "";
    try {
      const { app } = await import("electron");
      appPath = app?.getAppPath?.() || "";
    } catch {}

    let assetFile = "";
    let svgName = "Cerberus_Neutral_Idle_Motion.svg";
    let resName = "cerberus-neutral-idle-motion.svg";

    if (mode === "speaking") {
      assetFile = cerberusTalkAsset;
      svgName = "Expressions/Cerberus_Talk_Idle.svg";
      resName = "cerberus-talk-idle.svg";
    } else if (mode === "attention") {
      assetFile = cerberusAttentionAsset;
      svgName = "Expressions/Cerberus_Attention_Idle.svg";
      resName = "cerberus-attention-idle.svg";
    } else if (mode === "happy") {
      assetFile = cerberusHappyAsset;
      svgName = "Expressions/Cerberus_Happy_Idle.svg";
      resName = "cerberus-happy-idle.svg";
    } else if (mode === "pout") {
      assetFile = cerberusPoutAsset;
      svgName = "Expressions/Cerberus_Pout_Idle.svg";
      resName = "cerberus-pout-idle.svg";
    } else if (mode === "headpat") {
      assetFile = cerberusHeadPatAsset;
      svgName = "Expressions/Cerberus_Head_Pat.svg";
      resName = "cerberus-head-pat.svg";
    } else {
      assetFile = cerberusPicAsset;
      svgName = "Cerberus_Neutral_Idle_Motion.svg";
      resName = "cerberus-neutral-idle-motion.svg";
    }

    const resourcesPath =
      typeof process !== "undefined" && (process as any).resourcesPath
        ? (process as any).resourcesPath
        : "";

    const candidates = [
      assetFile,
      resourcesPath ? path.join(resourcesPath, resName) : "",
      resourcesPath ? path.join(resourcesPath, "app.asar.unpacked/resources", resName) : "",
      appPath ? path.join(appPath, "build", svgName) : "",
      appPath ? path.join(appPath, "resources", resName) : "",
      appPath ? path.join(appPath, "src/renderer/src/assets", path.basename(svgName)) : "",
      path.resolve(process.cwd(), "build", svgName),
      path.resolve(process.cwd(), "resources", resName),
      path.resolve(process.cwd(), "src/renderer/src/assets", path.basename(svgName)),
      path.resolve(__dirname, "../../resources", resName),
      path.resolve(__dirname, "../../../resources", resName),
      path.resolve(__dirname, "../../../../resources", resName),
    ].filter(Boolean);

    for (const filePath of candidates) {
      try {
        if (fs.existsSync(filePath)) {
          const b64 = fs.readFileSync(filePath).toString("base64");
          if (b64.length > 64) {
            const dataUri = `data:image/svg+xml;base64,${b64}`;
            this.cachedAvatarUris[mode] = dataUri;
            return dataUri;
          }
        }
      } catch {}
    }

    return "";
  }

  public static async getAvatarsMap(): Promise<Record<string, string>> {
    const [listening, thinking, speaking, idle, attention, happy, pout, headpat] =
      await Promise.all([
        this.getAvatarDataUriForMode("listening"),
        this.getAvatarDataUriForMode("thinking"),
        this.getAvatarDataUriForMode("speaking"),
        this.getAvatarDataUriForMode("idle"),
        this.getAvatarDataUriForMode("attention"),
        this.getAvatarDataUriForMode("happy"),
        this.getAvatarDataUriForMode("pout"),
        this.getAvatarDataUriForMode("headpat"),
      ]);
    return {
      listening,
      thinking,
      speaking,
      idle,
      attention: attention || idle,
      happy: happy || idle,
      pout: pout || idle,
      headpat: headpat || happy || idle,
    };
  }
}
