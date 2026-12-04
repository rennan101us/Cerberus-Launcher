import crypto from "node:crypto";
import { execFile } from "node:child_process";
import type { CrossOverGraphicsBackend, MacOSBenchmarkRun } from "@types";
import { RendererLabService } from "./renderer-lab-service";

export interface ActiveBenchmarkSession {
  gameTitle: string;
  gameObjectId?: string;
  renderer: CrossOverGraphicsBackend;
  recording: boolean;
  startedAt: number | null;
  buffer: string[];
}

export class MacOSBenchmarkService {
  private static activeSession: ActiveBenchmarkSession | null = null;
  private static runs: MacOSBenchmarkRun[] = [];
  private static hotkey = "Control+Alt+B";
  private static shortcutRegistered = false;

  public static getHotkey(): string {
    return this.hotkey;
  }

  public static setHotkey(newHotkey: string): void {
    this.hotkey = newHotkey || "Control+Alt+B";
  }

  public static listRuns(): MacOSBenchmarkRun[] {
    return [...this.runs].sort((a, b) => b.timestamp - a.timestamp);
  }

  public static deleteRun(id: string): boolean {
    const before = this.runs.length;
    this.runs = this.runs.filter((r) => r.id !== id);
    return this.runs.length < before;
  }

  public static getActiveSession(): ActiveBenchmarkSession | null {
    return this.activeSession;
  }

  public static startSession(params: {
    gameTitle: string;
    gameObjectId?: string;
    renderer: CrossOverGraphicsBackend;
  }): void {
    this.activeSession = {
      gameTitle: params.gameTitle,
      gameObjectId: params.gameObjectId,
      renderer: params.renderer,
      recording: false,
      startedAt: null,
      buffer: [],
    };
    this.registerGlobalHotkey();
  }

  public static stopSession(): void {
    if (this.activeSession?.recording) {
      this.toggleRecording();
    }
    this.activeSession = null;
    this.unregisterGlobalHotkey();
  }

  public static appendStderrChunk(chunk: string): void {
    if (!this.activeSession?.recording) return;
    if (chunk.includes("metal-HUD:")) {
      this.activeSession.buffer.push(chunk);
    }
  }

  public static toggleRecording(): MacOSBenchmarkRun | null {
    if (!this.activeSession) {
      this.playSystemSound("Basso");
      return null;
    }

    if (!this.activeSession.recording) {
      this.activeSession.recording = true;
      this.activeSession.startedAt = Date.now();
      this.activeSession.buffer = [];
      this.playSystemSound("Tink");
      return null;
    }

    this.activeSession.recording = false;
    const durationSeconds = Math.max(
      0.1,
      Math.round(
        ((Date.now() - (this.activeSession.startedAt ?? Date.now())) / 1000) *
          10
      ) / 10
    );
    const logText = this.activeSession.buffer.join("\n");
    const metrics = RendererLabService.parseMetalHudMetrics(logText);

    const run: MacOSBenchmarkRun = {
      id: crypto.randomUUID(),
      gameTitle: this.activeSession.gameTitle,
      gameObjectId: this.activeSession.gameObjectId,
      renderer: this.activeSession.renderer,
      avgFps: metrics.avgFps,
      onePercentLowFps: metrics.onePercentLowFps,
      pointOnePercentLowFps: metrics.pointOnePercentLowFps,
      avgGpuTimeMs: metrics.avgGpuTimeMs,
      sampleCount: metrics.sampleCount,
      durationSeconds,
      timestamp: Date.now(),
    };

    this.runs.unshift(run);
    if (this.runs.length > 50) {
      this.runs = this.runs.slice(0, 50);
    }
    this.playSystemSound("Pop");
    return run;
  }

  private static playSystemSound(name: "Tink" | "Pop" | "Basso"): void {
    if (process.platform !== "darwin") return;
    execFile(
      "/usr/bin/afplay",
      [`/System/Library/Sounds/${name}.aiff`],
      () => {}
    );
  }

  private static registerGlobalHotkey(): void {
    if (this.shortcutRegistered) return;
    try {
      // Dynamic require so unit tests running in plain Node don't fail on electron import
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { globalShortcut } = require("electron");
      if (globalShortcut?.register) {
        this.shortcutRegistered = globalShortcut.register(this.hotkey, () => {
          this.toggleRecording();
        });
      }
    } catch {
      // Ignore outside Electron main process
    }
  }

  private static unregisterGlobalHotkey(): void {
    if (!this.shortcutRegistered) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { globalShortcut } = require("electron");
      if (globalShortcut?.unregister) {
        globalShortcut.unregister(this.hotkey);
      }
    } catch {
      // Ignore outside Electron main process
    } finally {
      this.shortcutRegistered = false;
    }
  }
}
