/**
 * Injected JavaScript helpers for controlling and inspecting the hidden
 * music.youtube.com playback window without leaking into renderer bundles.
 */
export const YTMUSIC_PLAYER_STATE_SCRIPT = `
(() => {
  const video = document.querySelector('video');
  const titleEl = document.querySelector('ytmusic-player-bar .title');
  const bylineEl = document.querySelector('ytmusic-player-bar .byline');
  const imgEl = document.querySelector('ytmusic-player-bar img.image');
  const avatarBtn = document.querySelector('ytmusic-settings-button img, #avatar-btn img');
  const url = new URL(window.location.href);
  const videoId = url.searchParams.get('v') || '';

  return {
    isSignedIn: Boolean(avatarBtn),
    isPlaying: Boolean(video && !video.paused && !video.ended),
    currentTimeSec: video && Number.isFinite(video.currentTime) ? video.currentTime : 0,
    durationSec: video && Number.isFinite(video.duration) ? video.duration : 0,
    volume: video ? Math.round(video.volume * 100) : 75,
    isMuted: Boolean(video && video.muted),
    videoId,
    title: titleEl ? titleEl.textContent.trim() : '',
    artist: bylineEl ? bylineEl.textContent.trim().split('•')[0].trim() : '',
    artworkUrl: imgEl ? imgEl.src : '',
  };
})();
`;

export function buildYtMusicControlScript(
  action: "play" | "pause" | "toggle" | "next" | "previous" | "forward10" | "rewind10"
): string {
  switch (action) {
    case "play":
      return `(() => { const v = document.querySelector('video'); if (v && v.paused) v.play().catch(() => {}); })();`;
    case "pause":
      return `(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause(); })();`;
    case "toggle":
      return `(() => { const v = document.querySelector('video'); if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); })();`;
    case "next":
      return `(() => { const b = document.querySelector('ytmusic-player-bar .next-button'); if (b) b.click(); })();`;
    case "previous":
      return `(() => { const b = document.querySelector('ytmusic-player-bar .previous-button'); if (b) b.click(); })();`;
    case "forward10":
      return `(() => { const v = document.querySelector('video'); if (v) v.currentTime = Math.min(v.duration || v.currentTime + 10, v.currentTime + 10); })();`;
    case "rewind10":
      return `(() => { const v = document.querySelector('video'); if (v) v.currentTime = Math.max(0, v.currentTime - 10); })();`;
  }
}

export function buildYtMusicVolumeScript(volume0To100: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(volume0To100)));
  const normalized = (clamped / 100).toFixed(3);
  return `(() => {
    const v = document.querySelector('video');
    if (v) {
      v.muted = ${clamped === 0 ? "true" : "false"};
      v.volume = ${normalized};
    }
  })();`;
}

export function buildYtMusicSeekScript(timeSec: number): string {
  const safe = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
  return `(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${safe.toFixed(2)}; })();`;
}

export const YTMUSIC_SCRAPE_LYRICS_SCRIPT = `
(() => {
  const desc = document.querySelector('ytmusic-description-shelf-renderer yt-formatted-string.description');
  return desc ? desc.textContent.trim() : '';
})();
`;
