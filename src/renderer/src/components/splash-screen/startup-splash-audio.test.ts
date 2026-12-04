import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  DISABLE_STARTUP_SPLASH_SOUND_STORAGE_KEY,
  isStartupSplashSoundDisabled,
  playStartupSplashSoundOnce,
  resetStartupSplashSoundPlaybackStateForTests,
  setStartupSplashSoundDisabledCache,
  type StartupAudioLike,
} from "./startup-splash-audio.js";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("startup-splash-audio", () => {
  beforeEach(() => {
    resetStartupSplashSoundPlaybackStateForTests();
  });

  it("plays the startup clip once by default and ignores subsequent calls", () => {
    const storage = createMemoryStorage();
    let playCount = 0;
    let lastVolume = 0;
    let lastUrl = "";

    const createAudio = (url: string): StartupAudioLike => {
      lastUrl = url;
      return {
        volume: 1,
        play() {
          lastVolume = this.volume;
          playCount += 1;
          return Promise.resolve();
        },
      };
    };

    const first = playStartupSplashSoundOnce("cerberus-startup-jp.mp3", {
      storage,
      createAudio,
    });
    const second = playStartupSplashSoundOnce("cerberus-startup-jp.mp3", {
      storage,
      createAudio,
    });

    assert.equal(first, true);
    assert.equal(second, false);
    assert.equal(playCount, 1);
    assert.equal(lastUrl, "cerberus-startup-jp.mp3");
    assert.equal(lastVolume, 0.9);
  });

  it("does not play when disableStartupSplashSound is enabled in storage", () => {
    const storage = createMemoryStorage();
    setStartupSplashSoundDisabledCache(true, storage);
    assert.equal(
      storage.getItem(DISABLE_STARTUP_SPLASH_SOUND_STORAGE_KEY),
      "true"
    );
    assert.equal(isStartupSplashSoundDisabled(storage), true);

    let playCount = 0;
    const played = playStartupSplashSoundOnce("cerberus-startup-jp.mp3", {
      storage,
      createAudio: () => ({
        volume: 1,
        play() {
          playCount += 1;
        },
      }),
    });

    assert.equal(played, false);
    assert.equal(playCount, 0);
  });
});
