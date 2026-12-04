const CHROME_OPACITY_KEY = "cerberus:chrome:opacity";
const DEFAULT_CHROME_OPACITY_PCT = 8;

export function getStoredChromeOpacityPct(): number {
  try {
    const raw = localStorage.getItem(CHROME_OPACITY_KEY);
    if (raw === null) return DEFAULT_CHROME_OPACITY_PCT;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.min(100, Math.round(parsed)));
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_CHROME_OPACITY_PCT;
}

export function applyChromeOpacityPct(pct: number, persist = true): number {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const alpha = Number((clamped / 100).toFixed(2));
  const blurPx = clamped === 0 ? "0px" : "18px";
  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty("--bp-chrome-opacity", String(alpha));
    document.documentElement.style.setProperty("--bp-chrome-blur", blurPx);
  }
  try {
    if (persist) localStorage.setItem(CHROME_OPACITY_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
  return clamped;
}

export function initChromeOpacity(): void {
  applyChromeOpacityPct(getStoredChromeOpacityPct(), false);
}
