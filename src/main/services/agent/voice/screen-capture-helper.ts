const VISUAL_INTENT_REGEX =
  /\b(olha(r)?\s+(a\s+|minha\s+)?tela|v[êe]\s+(a\s+|minha\s+)?tela|o\s+que\s+(eu\s+)?fa[çc]o\s+aqui|nessa\s+fase|nesta\s+fase|esse\s+puzzle|este\s+puzzle|esse\s+chefe|este\s+chefe|como\s+passo\s+daqui|onde\s+(eu\s+)?estou|look\s+at\s+my\s+screen|what\s+do\s+i\s+do\s+here|this\s+room|this\s+puzzle|analisa(r)?\s+(a\s+)?tela|tira\s+um\s+print|capture\s+screen)\b/i;

export function hasVisualScreenIntent(text: string): boolean {
  if (!text || text.trim().length < 4) return false;
  return VISUAL_INTENT_REGEX.test(text);
}

/**
 * Captura 1 frame leve (JPEG Base64) da tela/janela ativa do jogo para que a
 * Cerberus consiga analisar a fase atual mesmo quando acionada só por voz na Soundwave.
 */
export async function captureActiveGameScreen(
  preferredGameTitle?: string
): Promise<string | null> {
  try {
    const electron = await import("electron");
    const desktopCapturer =
      electron.desktopCapturer || (electron.default as any)?.desktopCapturer;
    if (!desktopCapturer?.getSources) return null;

    const sources = await desktopCapturer.getSources({
      types: ["window", "screen"],
      thumbnailSize: { width: 1280, height: 720 },
      fetchWindowIcons: false,
    });

    if (!sources || sources.length === 0) return null;

    let chosen = null as (typeof sources)[number] | null;
    const normalizedGame = (preferredGameTitle || "").toLowerCase().trim();
    if (normalizedGame) {
      chosen =
        sources.find(
          (s) =>
            s.id.startsWith("window:") &&
            s.name.toLowerCase().includes(normalizedGame)
        ) ?? null;
    }

    if (!chosen) {
      chosen =
        sources.find((s) => s.id.startsWith("screen:")) ?? sources[0] ?? null;
    }

    if (!chosen?.thumbnail || chosen.thumbnail.isEmpty()) return null;

    const jpegBuffer = chosen.thumbnail.toJPEG(78);
    if (!jpegBuffer || jpegBuffer.length === 0) return null;

    return `data:image/jpeg;base64,${jpegBuffer.toString("base64")}`;
  } catch {
    return null;
  }
}
