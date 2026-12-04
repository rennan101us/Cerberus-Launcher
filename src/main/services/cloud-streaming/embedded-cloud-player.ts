import { WindowManager } from "@main/services/window-manager";
import { EmbeddedCloudPlayerImplLayer2 } from "./embedded-cloud-player-parts/embedded-cloud-player-layer-2";
import type { EmbeddedBounds } from "./embedded-cloud-player-parts/embedded-cloud-player-shared";
export * from "./embedded-cloud-player-parts/embedded-cloud-player-shared";

export class EmbeddedCloudPlayerImpl extends EmbeddedCloudPlayerImplLayer2 {
  public setBounds(bounds: EmbeddedBounds): void {
    this.lastBounds = {
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    if (this.view && this.state?.visible) {
      this.view.setBounds(this.lastBounds);
    }
  }

  public toggleMute(): boolean {
    if (!this.view || !this.state) return false;
    const nextMuted = !this.state.isMuted;
    this.view.webContents.setAudioMuted(nextMuted);
    this.state.isMuted = nextMuted;
    this.broadcastState();
    return nextMuted;
  }

  public toggleFullscreen(): boolean {
    const mainWindow = WindowManager.mainWindow;
    if (!mainWindow || mainWindow.isDestroyed() || !this.state) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    this.state.isFullscreen = next;
    this.broadcastState();
    return next;
  }

  public reload(): void {
    if (!this.view) return;
    this.view.webContents.reload();
  }
}

export const EmbeddedCloudPlayer = new EmbeddedCloudPlayerImpl();
