import "./music-settings-section.scss";
import { musicUiCache } from "../music/music-ui-cache";
import { MUSIC_GENRES, type MusicGenre } from "../../../../shared/music-genres";
import { FocusItem } from "../../components/common/focus-item";
import { VerticalFocusGroup } from "../../components/common/vertical-focus-group";
import { useCallback, useEffect, useState } from "react";
import type {
  MusicSettings,
  MusicStreamCacheStats,
} from "../../../../types/ipc/music.ipc.types";
import { Button } from "../../components/common/button";
import { SettingsSection } from "./settings-section";

const DEFAULT_SETTINGS: MusicSettings = {
  miniPlayerOpacityMode: "both",
  integratedSoundwaveMode: false,
  blockPoliticalPodcasts: true,
  torrentCacheLimitMb: 2048,
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

function formatLimitMb(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb} MB`;
}

export function MusicSettingsSection({ className }: { className?: string }) {
  const [settings, setSettings] = useState<MusicSettings>(DEFAULT_SETTINGS);
  const [cacheStats, setCacheStats] = useState<MusicStreamCacheStats | null>(null);
  const [savingGenres, setSavingGenres] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearedMsg, setClearedMsg] = useState(false);
  const [clearingStream, setClearingStream] = useState(false);
  const [clearedStreamMsg, setClearedStreamMsg] = useState<string | null>(null);

  const refreshCacheStats = useCallback(() => {
    void window.electron
      .musicGetStreamCacheStats()
      .then(setCacheStats)
      .catch(() => {});
  }, []);

  useEffect(() => {
    void window.electron
      .musicGetSettings()
      .then(setSettings)
      .catch(() => {});
    refreshCacheStats();
  }, [refreshCacheStats]);

  const update = async (partial: Partial<MusicSettings>) => {
    const next = await window.electron.musicUpdateSettings(partial);
    setSettings(next);
    if (partial.blockedGenres) {
      Object.assign(musicUiCache, {
        library: null, novidades: null, novidadesPage: 0,
        radioShelves: null, radioPage: 0, recommendedArtists: null,
      });
      musicUiCache.artistDetails.clear();
      musicUiCache.albumDetails.clear();
    }
    if (typeof partial.torrentCacheLimitMb === "number") {
      refreshCacheStats();
    }
  };

  const handleClearCache = async () => {
    setClearing(true);
    setClearedMsg(false);
    try {
      await window.electron.musicClearCache();
      setClearedMsg(true);
    } finally {
      setClearing(false);
    }
  };

  const handleClearStreamCache = async () => {
    setClearingStream(true);
    setClearedStreamMsg(null);
    try {
      const res = await window.electron.musicClearStreamCache();
      setClearedStreamMsg(
        `Cache de streaming limpo (${formatBytes(res.clearedBytes)} liberados).`
      );
      refreshCacheStats();
    } finally {
      setClearingStream(false);
    }
  };

  const cacheLimitMb = settings.torrentCacheLimitMb ?? 2048;

  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <SettingsSection title="Gêneros de música" description="Marque os gêneros que deseja ocultar em toda a área de música.">
        <VerticalFocusGroup regionId="music-genre-filters">
          {(Object.keys(MUSIC_GENRES) as MusicGenre[]).map((genre) => (
            <label key={genre} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FocusItem id={`music-genre-${genre}`} asChild>
                <input
                  type="checkbox"
                  data-navigation-click
                  className="bp-music-genre-checkbox"
                  checked={settings.blockedGenres?.includes(genre) ?? false}
                  aria-disabled={savingGenres}
                  onChange={async (event) => {
                    if (savingGenres) return;
                    const checked = event.currentTarget.checked;
                    const blocked = settings.blockedGenres ?? [];
                    setSavingGenres(true);
                    try {
                      await update({
                        blockedGenres: checked ? [...blocked, genre] : blocked.filter((item) => item !== genre),
                      });
                    } finally {
                      setSavingGenres(false);
                    }
                  }}
                  style={{ accentColor: "var(--bp-highlight)", outlineOffset: 4 }}
                />
              </FocusItem>
              {MUSIC_GENRES[genre]}
            </label>
          ))}
        </VerticalFocusGroup>
      </SettingsSection>
      <SettingsSection
        title="Opacidade do Miniplayer"
        description="Escolha o que o slider de opacidade do miniplayer deve controlar."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.miniPlayerOpacityMode === "both"}
              onChange={() => void update({ miniPlayerOpacityMode: "both" })}
            />
            <span>Aplicar opacidade nas janelas retráteis + miniplayer</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.miniPlayerOpacityMode === "panels-only"}
              onChange={() => void update({ miniPlayerOpacityMode: "panels-only" })}
            />
            <span>Aplicar opacidade somente nas janelas retráteis do miniplayer</span>
          </label>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Modo Integrado Cerberus Soundwave + Miniplayer"
        description="Unifica o orb de voz da Cerberus Soundwave com os controles do miniplayer em uma única pílula flutuante."
      >
        <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={settings.integratedSoundwaveMode}
            onChange={(e) =>
              void update({ integratedSoundwaveMode: e.target.checked })
            }
          />
          <span>Ativar modo integrado Cerberus Soundwave + Miniplayer</span>
        </label>
      </SettingsSection>

      <SettingsSection
        title="Cache de Streaming de Música"
        description="Controla o espaço em disco usado para replay instantâneo de faixas (remoção automática LRU, sem seeding em segundo plano)."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>Limite do cache local</span>
              <strong>{formatLimitMb(cacheLimitMb)}</strong>
            </div>
            <input
              type="range"
              min={512}
              max={20480}
              step={512}
              value={cacheLimitMb}
              aria-label="Limite do cache de streaming de música"
              onChange={(e) =>
                void update({ torrentCacheLimitMb: Number(e.target.value) })
              }
              style={{ width: "100%", accentColor: "var(--bp-highlight, #dc2626)" }}
            />
            <span style={{ fontSize: 12, opacity: 0.78 }}>
              {cacheStats
                ? `Em uso: ${formatBytes(cacheStats.usedBytes)} / ${formatBytes(cacheStats.limitBytes)} (${cacheStats.fileCount} ${cacheStats.fileCount === 1 ? "arquivo" : "arquivos"})`
                : "Calculando uso do cache..."}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <Button
              variant="secondary"
              size="small"
              focusId="settings-music-clear-stream-cache"
              loading={clearingStream}
              onClick={() => void handleClearStreamCache()}
            >
              Limpar cache de streaming
            </Button>
            {clearedStreamMsg && (
              <span style={{ fontSize: 13, color: "var(--bp-highlight, #86efac)" }}>
                {clearedStreamMsg}
              </span>
            )}
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Podcasts & Catálogo"
        description="Filtros de conteúdo e manutenção do cache local de música."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.blockPoliticalPodcasts}
              onChange={(e) =>
                void update({ blockPoliticalPodcasts: e.target.checked })
              }
            />
            <span>Ocultar podcasts sobre política (blacklist automática)</span>
          </label>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Button
              variant="secondary"
              size="small"
              focusId="settings-music-clear-cache"
              loading={clearing}
              onClick={() => void handleClearCache()}
            >
              Limpar cache de catálogo e capas
            </Button>
            {clearedMsg && (
              <span style={{ fontSize: 13, color: "var(--bp-highlight, #86efac)" }}>
                Cache limpo com sucesso.
              </span>
            )}
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
