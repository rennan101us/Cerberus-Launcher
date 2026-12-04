import { HISTORY_ROWS_SCRIPT } from "./google-history-script";
import { BrowserWindow, session } from "electron";
import { createHash } from "node:crypto";
import type { MusicTrack } from "../../../types/ipc/music.ipc.types";
import { MUSIC_PARTITION } from "./ytmusic-engine";

let cached: { account: string; expires: number; tracks: MusicTrack[] } | null =
  null;
export async function getGoogleMusicSignals(): Promise<{
  tracks: MusicTrack[];
  warning?: string;
}> {
  const cookies = await session
    .fromPartition(MUSIC_PARTITION)
    .cookies.get({ domain: "youtube.com" });
  const credentials = cookies.filter((cookie) =>
    /SAPISID|SSID|LOGIN_INFO/.test(cookie.name)
  );
  if (!credentials.length) return { tracks: [] };
  const account = createHash("sha256")
    .update(
      credentials
        .map((cookie) => `${cookie.name}:${cookie.value}`)
        .sort()
        .join("|")
    )
    .digest("hex");
  if (cached?.account === account && cached.expires > Date.now())
    return { tracks: cached.tracks };
  // Read history in a separate session-sharing window; never navigate the audio player.
  const window = new BrowserWindow({
    show: false,
    width: 1000,
    height: 800,
    webPreferences: {
      partition: MUSIC_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      window.loadURL("https://music.youtube.com/history"),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Tempo excedido ao ler o histórico Google.")),
          20000
        );
      }),
    ]);
    clearTimeout(timer);
    const tracks = new Map<string, MusicTrack>();
    for (let page = 0; page < 5; page++) {
      const rows = (await window.webContents.executeJavaScript(
        HISTORY_ROWS_SCRIPT
      )) as MusicTrack[];
      for (const row of rows)
        if (/^[\w-]{11}$/.test(row.id)) tracks.set(row.id, row);
      if (tracks.size >= 100) break;
      await window.webContents.executeJavaScript(
        "document.scrollingElement?.scrollBy(0, 900)"
      );
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
    const result = [...tracks.values()].slice(0, 100);
    if (result.length)
      cached = { account, expires: Date.now() + 60000, tracks: result };
    return result.length
      ? { tracks: result }
      : {
          tracks: [],
          warning:
            "O YouTube não disponibilizou histórico recente para esta conta. As recomendações locais continuam disponíveis.",
        };
  } catch {
    return {
      tracks: [],
      warning:
        "Não foi possível consultar o histórico Google agora. As recomendações locais continuam disponíveis.",
    };
  } finally {
    clearTimeout(timer);
    if (!window.isDestroyed()) window.destroy();
  }
}
