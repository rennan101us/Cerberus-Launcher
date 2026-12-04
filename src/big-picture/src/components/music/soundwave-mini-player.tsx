import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { BellIcon, MusicNotesIcon, XIcon } from "@phosphor-icons/react";
import "./soundwave-mini-player.scss";

/**
 * Syncs the dedicated Electron always-on-top Mini-Player overlay visibility
 * (strictly hidden on /music so there are never 2 players on screen) and
 * provides the 1s Select/View (or Cmd+Shift+O) Overlay Quick Switcher.
 */
export function SoundwaveMiniPlayer() {
  const location = useLocation();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const selectDownAtRef = useRef<number | null>(null);

  const isMusicRoute =
    location.pathname.toLowerCase().includes("music") ||
    location.hash.toLowerCase().includes("music");

  useEffect(() => {
    void window.electron.musicSetMiniPlayerVisible(!isMusicRoute).catch(() => {});
  }, [isMusicRoute]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setSwitcherOpen((prev) => !prev);
      } else if (switcherOpen && (e.key === "Escape" || e.key === "Backspace")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setSwitcherOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [switcherOpen]);

  // Gamepad 1s long-press on Select/View (button index 8)
  useEffect(() => {
    let raf = 0;
    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);
      const selectPressed = Boolean(pad?.buttons?.[8]?.pressed && !pad.buttons[9]?.pressed);
      if (selectPressed) {
        if (selectDownAtRef.current === null) {
          selectDownAtRef.current = performance.now();
        } else if (performance.now() - selectDownAtRef.current >= 1000) {
          selectDownAtRef.current = Number.POSITIVE_INFINITY;
          setSwitcherOpen((prev) => !prev);
        }
      } else {
        selectDownAtRef.current = null;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!switcherOpen) return null;

  return (
    <div className="bp-sw-switcher-backdrop" role="dialog" aria-label="Menu Rápido de Overlay">
      <div className="bp-sw-switcher">
        <div className="bp-sw-switcher__head">
          <strong>Overlay Rápido (Select 1s / ⌘⇧O)</strong>
          <button type="button" onClick={() => setSwitcherOpen(false)} aria-label="Fechar">
            <XIcon size={16} />
          </button>
        </div>
        <div className="bp-sw-switcher__actions">
          <button
            type="button"
            onClick={() => {
              void window.electron.musicToggleOverlaySwitcher();
              setSwitcherOpen(false);
            }}
          >
            <MusicNotesIcon size={20} />
            <span>Mini-Player Flutuante</span>
          </button>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent("cerberus:soundwave-focus-notifications"));
              setSwitcherOpen(false);
            }}
          >
            <BellIcon size={20} />
            <span>Notificações Soundwave</span>
          </button>
        </div>
      </div>
    </div>
  );
}
