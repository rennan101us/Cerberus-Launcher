import {
  DIRECT_PLAYER_CSS,
  buildDirectInlineVideoUrl,
  getTitle,
  getVideoInfo,
  nativeQuality,
  selectQuality,
} from "./music-inline-video-quality";
import { type BrowserWindow, WebContentsView } from "electron";
import type {
  MusicInlineVideoBounds,
  MusicInlineVideoOptions,
  MusicPlayerState,
} from "../../../types/ipc/music.ipc.types";
import { nativeAudioEngine } from "./native-audio-engine";
import { CerberusYouTubeAdBlocker } from "../pip/youtube-adblock.js";
import { PIP_PARTITION } from "../pip/pip-window-service-parts/pip-window-service-layer-1";

function clampBounds(bounds: MusicInlineVideoBounds): Electron.Rectangle {
  return {
    x: Math.max(0, Math.round(bounds.x)),
    y: Math.max(0, Math.round(bounds.y)),
    width: Math.max(1, Math.round(bounds.width)),
    height: Math.max(1, Math.round(bounds.height)),
  };
}

class MusicInlineVideoService {
  private hostWindow: BrowserWindow | null = null;
  private view: WebContentsView | null = null;
  private currentVideoId = "";
  private state: MusicPlayerState | null = null;
  private ready = false;
  private controlled = false;
  private audible = false;
  private startPlaying = false;
  private active = false;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private polling = false;
  private onPlayback:
    | ((snapshot: {
        isPlaying: boolean;
        currentTimeSec: number;
        durationSec: number;
      }) => void)
    | undefined;

  public setPlaybackListener(listener: typeof this.onPlayback): void {
    this.onPlayback = listener;
  }

  public isActiveFor(trackId?: string): boolean {
    return this.active && !!trackId?.includes(this.currentVideoId);
  }

  private async pollPlayback(): Promise<void> {
    const wc = this.view?.webContents;
    if (!this.active || this.polling || !wc || wc.isDestroyed()) return;
    this.polling = true;
    try {
      const snapshot = await wc.executeJavaScript(`(() => {
        const video = document.querySelector("video.html5-main-video");
        if (!video || document.querySelector(".ad-showing")) return null;
        return { isPlaying: !video.paused && !video.ended, currentTimeSec: video.currentTime, durationSec: video.duration };
      })()`);
      if (snapshot && this.active && this.view?.webContents === wc)
        this.onPlayback?.(snapshot);
    } catch {
      // The view may be changing tracks.
    } finally {
      this.polling = false;
    }
  }

  public async playback(action: string, seconds?: number): Promise<void> {
    const wc = this.view?.webContents;
    if (!this.active || !wc || wc.isDestroyed()) return;
    await wc
      .executeJavaScript(
        `(async () => {
      const video = document.querySelector("video.html5-main-video");
      if (!video) return;
      const action = ${JSON.stringify(action)};
      if (action === "seek") video.currentTime = ${Number.isFinite(seconds) ? Math.max(0, seconds!) : 0};
      if (action === "forward10") video.currentTime = Math.min(video.duration, video.currentTime + 10);
      if (action === "rewind10") video.currentTime = Math.max(0, video.currentTime - 10);
      if (action === "pause" || (action === "toggle" && !video.paused)) video.pause();
      else if (action === "play" || action === "toggle") await video.play();
    })()`
      )
      .catch(() => {});
    await this.pollPlayback();
  }

  public sync(state: MusicPlayerState): void {
    this.state = state;
    const wc = this.view?.webContents;
    if (!this.ready || !wc || wc.isDestroyed()) return;
    if (!state.track?.id.includes(this.currentVideoId)) {
      if (this.active) this.close();
      return;
    }
    const takingOver = this.audible && !this.active;
    void wc
      .executeJavaScript(
        `(() => {
      const video = document.querySelector("video.html5-main-video");
      if (!video || video.readyState < 2) return false;
      video.volume = ${Math.max(0, Math.min(1, state.volume / 100))};
      video.muted = ${state.isMuted};

      return true;
    })()`
      )
      .then((ready) => {
        if (
          ready &&
          takingOver &&
          !this.active &&
          this.view?.webContents === wc &&
          !wc.isDestroyed()
        ) {
          this.active = true;
          nativeAudioEngine.setVideoAudioActive(true);
          wc.setAudioMuted(false);
          this.pollTimer = setInterval(() => void this.pollPlayback(), 500);
          if (!this.startPlaying && !state.isPlaying)
            void this.playback("pause");
        }
      })
      .catch(() => {});
  }

  public getTitle() {
    const wc = this.ready ? this.view?.webContents : undefined;
    return wc && !wc.isDestroyed() ? getTitle(wc) : Promise.resolve("");
  }

  public getVideoInfo() {
    const wc =
      this.ready && this.controlled ? this.view?.webContents : undefined;
    return wc && !wc.isDestroyed()
      ? getVideoInfo(wc)
      : Promise.resolve({ title: "", qualities: [] });
  }

  public selectQuality(label: string) {
    const wc =
      this.ready && this.controlled ? this.view?.webContents : undefined;
    return wc && !wc.isDestroyed()
      ? selectQuality(wc, label)
      : Promise.resolve(false);
  }

  public nativeQuality(action: Parameters<typeof nativeQuality>[1]) {
    const wc =
      this.ready && this.controlled ? this.view?.webContents : undefined;
    return wc && !wc.isDestroyed()
      ? nativeQuality(wc, action)
      : Promise.resolve(false);
  }

  public async open(
    win: BrowserWindow,
    youtubeId: string,
    bounds: MusicInlineVideoBounds,
    options?: MusicInlineVideoOptions
  ): Promise<boolean> {
    const cleanId = youtubeId.trim();
    if (!cleanId || win.isDestroyed()) return false;

    const rect = clampBounds(bounds);
    const shouldMute = options?.muted !== false;

    if (
      this.view &&
      this.hostWindow === win &&
      !win.isDestroyed() &&
      this.currentVideoId === cleanId
    ) {
      this.view.setBounds(rect);
      this.audible = !shouldMute;
      if (this.state) this.sync(this.state);
      return true;
    }

    this.close();

    const view = new WebContentsView({
      webPreferences: {
        partition: PIP_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        autoplayPolicy: "no-user-gesture-required",
      },
    });

    this.hostWindow = win;
    this.view = view;
    this.currentVideoId = cleanId;
    this.controlled = options?.headerControls === true;
    this.audible = !shouldMute;
    this.startPlaying = options?.startPlaying === true;

    CerberusYouTubeAdBlocker.attachToSession(view.webContents.session);
    CerberusYouTubeAdBlocker.attachToWebContents(view.webContents);
    view.webContents.setAudioMuted(true);
    view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

    view.webContents.on("will-navigate", (event, url) => {
      if (!url.startsWith("https://www.youtube.com/watch")) {
        event.preventDefault();
      }
    });

    const applyLayout = () => {
      if (this.view !== view || view.webContents.isDestroyed()) return;
      const css = this.controlled
        ? DIRECT_PLAYER_CSS +
          ".ytp-chrome-bottom, html:not([data-cerberus-quality]) .ytp-settings-menu { opacity: 0 !important; pointer-events: none !important; }"
        : DIRECT_PLAYER_CSS;
      void view.webContents.insertCSS(css).catch(() => {});
      this.ready = true;
      if (this.state) this.sync(this.state);
      void view.webContents.executeJavaScript("window.dispatchEvent(new Event('resize'))").catch(() => {});
    };

    const readinessTimer = setInterval(() => {
      if (this.view !== view || this.active || view.webContents.isDestroyed()) {
        clearInterval(readinessTimer);
      } else if (this.state) {
        this.sync(this.state);
      }
    }, 500);
    view.webContents.once("destroyed", () => {
      clearInterval(readinessTimer);
      if (this.view === view) this.close();
    });
    view.webContents.on("dom-ready", applyLayout);
    view.webContents.on("did-finish-load", applyLayout);

    win.contentView.addChildView(view);
    view.setBounds(rect);

    const url = buildDirectInlineVideoUrl(cleanId, options?.startSec);
    void view.webContents
      .loadURL(url, {
        httpReferrer: "https://www.youtube.com/",
      })
      .catch(() => {});

    return true;
  }

  public setBounds(bounds: MusicInlineVideoBounds): boolean {
    if (!this.view || !this.hostWindow || this.hostWindow.isDestroyed()) {
      return false;
    }
    this.view.setBounds(clampBounds(bounds));
    return true;
  }

  public close(): boolean {
    this.ready = false;
    if (this.isActiveFor(this.state?.track?.id) && this.state) {
      void nativeAudioEngine.seek(this.state.currentTimeSec);
      void nativeAudioEngine.control(this.state.isPlaying ? "play" : "pause");
    }
    this.active = false;
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
    nativeAudioEngine.setVideoAudioActive(false);
    if (this.view && this.hostWindow && !this.hostWindow.isDestroyed()) {
      try {
        this.hostWindow.contentView.removeChildView(this.view);
      } catch {
        // ignore if already removed
      }
    }
    if (this.view && !this.view.webContents.isDestroyed()) {
      try {
        this.view.webContents.close();
      } catch {
        // ignore close errors
      }
    }
    this.view = null;
    this.hostWindow = null;
    this.currentVideoId = "";
    return true;
  }
}

export const musicInlineVideoService = new MusicInlineVideoService();
