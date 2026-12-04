export const DISABLE_STARTUP_SPLASH_SOUND_STORAGE_KEY =
  "cerberus:disableStartupSplashSound";

let hasPlayedStartupSplashSound = false;

export interface StartupAudioLike {
  volume: number;
  play: () => Promise<void> | void;
}

export function isStartupSplashSoundDisabled(
  storage: Pick<Storage, "getItem"> | undefined = typeof window !== "undefined"
    ? window.localStorage
    : undefined
): boolean {
  try {
    return storage?.getItem(DISABLE_STARTUP_SPLASH_SOUND_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setStartupSplashSoundDisabledCache(
  disabled: boolean,
  storage: Pick<Storage, "setItem"> | undefined = typeof window !== "undefined"
    ? window.localStorage
    : undefined
): void {
  try {
    storage?.setItem(
      DISABLE_STARTUP_SPLASH_SOUND_STORAGE_KEY,
      disabled ? "true" : "false"
    );
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

export function resetStartupSplashSoundPlaybackStateForTests(): void {
  hasPlayedStartupSplashSound = false;
}

export function playStartupSplashSoundOnce(
  audioUrl: string,
  options?: {
    storage?: Pick<Storage, "getItem">;
    createAudio?: (url: string) => StartupAudioLike;
    volume?: number;
  }
): boolean {
  if (hasPlayedStartupSplashSound) {
    return false;
  }

  if (isStartupSplashSoundDisabled(options?.storage)) {
    hasPlayedStartupSplashSound = true;
    return false;
  }

  hasPlayedStartupSplashSound = true;

  const startPlayback = () => {
    try {
      const createAudio =
        options?.createAudio ?? ((url: string) => new Audio(url));
      const audio = createAudio(audioUrl);
      audio.volume = options?.volume ?? 0.9;
      const result = audio.play();
      if (result && typeof result.catch === "function") {
        result.catch(() => {
          // Ignore playback rejection when no audio output device is available
        });
      }
    } catch {
      // Ignore audio initialization errors
    }
  };

  // Deduplicate across multiple Electron windows (mainWindow + bigPicture)
  const claimFn =
    !options?.createAudio && typeof window !== "undefined"
      ? (window.electron as unknown as {
          claimStartupSplashAudio?: () => Promise<boolean>;
        })?.claimStartupSplashAudio
      : undefined;

  if (claimFn) {
    void claimFn()
      .then((allowed) => {
        if (allowed) startPlayback();
      })
      .catch(() => {});
    return true;
  }

  startPlayback();
  return true;
}
