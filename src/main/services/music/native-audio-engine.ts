import { app, BrowserWindow } from "electron";
import { audioStreamProxy } from "./audio-stream-proxy.js";

export interface NativeAudioSnapshot {
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  readyState: number;
}

export interface NativeAudioCallbacks {
  onEnded?: () => void;
  onError?: (reason: string) => void;
  onStateChange?: (snapshot: NativeAudioSnapshot) => void;
}

const AUDIO_HOST_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;background:#000">
<audio id="cerberus-audio" preload="auto"></audio>
<script>
  const audio = document.getElementById("cerberus-audio");
  audio.addEventListener("ended", () => console.debug("__AUDIO_EVT__:ended"));
  audio.addEventListener("error", () => {
    const code = audio.error ? audio.error.code : 0;
    console.debug("__AUDIO_EVT__:error:" + code);
  });
  audio.addEventListener("playing", () => console.debug("__AUDIO_EVT__:playing"));
  audio.addEventListener("pause", () => console.debug("__AUDIO_EVT__:pause"));
  window.__cerberusAudio = {
    load(url, volumePct) {
      audio.pause();
      audio.volume = Math.max(0, Math.min(1, volumePct / 100));
      audio.src = url;
      audio.load();
      return audio.play().then(() => true).catch((err) => {
        console.debug("__AUDIO_EVT__:play-reject:" + (err && err.message ? err.message : "unknown"));
        return false;
      });
    },
    play() { return audio.play().catch(() => {}); },
    pause() { audio.pause(); },
    toggle() {
      if (audio.paused) return audio.play().catch(() => {});
      audio.pause();
    },
    seek(sec) {
      if (Number.isFinite(sec)) {
        audio.currentTime = Math.max(0, sec);
      }
    },
    delta(offsetSec) {
      audio.currentTime = Math.max(0, (audio.currentTime || 0) + offsetSec);
    },
    setVolume(volumePct) {
      audio.volume = Math.max(0, Math.min(1, volumePct / 100));
      audio.muted = volumePct <= 0;
    },
    stop() {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    },
    snapshot() {
      return {
        isPlaying: !audio.paused && !audio.ended,
        currentTimeSec: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        durationSec: Number.isFinite(audio.duration) ? audio.duration : 0,
        volume: Math.round((audio.muted ? 0 : audio.volume) * 100),
        readyState: audio.readyState || 0,
      };
    }
  };
</script>
</body>
</html>`;

export class NativeAudioEngine {
  private win: BrowserWindow | null = null;
  private readyPromise: Promise<BrowserWindow> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private callbacks: NativeAudioCallbacks = {};

  constructor() {
    app.on("before-quit", () => this.dispose());
  }

  public setCallbacks(callbacks: NativeAudioCallbacks): void {
    this.callbacks = callbacks;
  }

  public async ensureWindow(): Promise<BrowserWindow> {
    if (this.win && !this.win.isDestroyed()) return this.win;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = (async () => {
      const win = new BrowserWindow({
        show: false,
        width: 320,
        height: 180,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          webSecurity: false,
          backgroundThrottling: false,
          autoplayPolicy: "no-user-gesture-required",
        },
      });
      this.win = win;
      win.webContents.setAudioMuted(this.videoAudioActive);

      win.webContents.on("console-message", (_event, _level, message) => {
        if (typeof message !== "string" || !message.startsWith("__AUDIO_EVT__:")) {
          return;
        }
        const payload = message.slice("__AUDIO_EVT__:".length);
        if (payload === "ended") {
          this.callbacks.onEnded?.();
        } else if (payload.startsWith("error:")) {
          this.callbacks.onError?.(payload);
        } else if (payload === "playing" || payload === "pause") {
          void this.pollNow();
        }
      });

      win.on("closed", () => {
        this.win = null;
        this.readyPromise = null;
        this.stopPolling();
      });

      await win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(AUDIO_HOST_HTML)}`
      );
      this.startPolling();
      return win;
    })();

    return this.readyPromise;
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.pollNow();
    }, 1000);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public async pollNow(): Promise<NativeAudioSnapshot | null> {
    if (!this.win || this.win.isDestroyed()) return null;
    try {
      const snap = (await this.win.webContents.executeJavaScript(
        `window.__cerberusAudio ? window.__cerberusAudio.snapshot() : null`
      )) as NativeAudioSnapshot | null;
      if (snap) this.callbacks.onStateChange?.(snap);
      return snap;
    } catch {
      return null;
    }
  }

  public async loadAndPlay(url: string, volumePct: number): Promise<boolean> {
    const win = await this.ensureWindow();
    const safeUrl = JSON.stringify(url);
    const vol = Math.max(0, Math.min(100, Math.round(volumePct)));
    const ok = await win.webContents
      .executeJavaScript(`window.__cerberusAudio.load(${safeUrl}, ${vol})`)
      .catch(() => false);
    return Boolean(ok);
  }

  public async control(
    action: "play" | "pause" | "toggle" | "forward10" | "rewind10"
  ): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    const expr =
      action === "forward10"
        ? `window.__cerberusAudio.delta(10)`
        : action === "rewind10"
          ? `window.__cerberusAudio.delta(-10)`
          : `window.__cerberusAudio.${action}()`;
    await this.win.webContents.executeJavaScript(expr).catch(() => {});
    await this.pollNow();
  }

  public async seek(timeSec: number): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    const safe = Math.max(0, Number(timeSec) || 0);
    await this.win.webContents
      .executeJavaScript(`window.__cerberusAudio.seek(${safe})`)
      .catch(() => {});
  }

  private videoAudioActive = false;

  public setVideoAudioActive(active: boolean): void {
    this.videoAudioActive = active;
    if (this.win && !this.win.isDestroyed()) this.win.webContents.setAudioMuted(active);
  }

  public async setVolume(volumePct: number): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    const vol = Math.max(0, Math.min(100, Math.round(volumePct)));
    await this.win.webContents
      .executeJavaScript(`window.__cerberusAudio.setVolume(${vol})`)
      .catch(() => {});
  }

  public stop(): void {
    if (!this.win || this.win.isDestroyed()) return;
    void this.win.webContents
      .executeJavaScript(`window.__cerberusAudio && window.__cerberusAudio.stop()`)
      .catch(() => {});
  }

  public dispose(): void {
    this.stopPolling();
    audioStreamProxy.dispose();
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
    this.readyPromise = null;
  }
}

export const nativeAudioEngine = new NativeAudioEngine();
