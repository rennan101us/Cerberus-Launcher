import { useCallback, useEffect, useRef, useState } from "react";
import {
  SpeakerHighIcon,
  SpeakerLowIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react";
import { useNavigationScreenActions } from "../../hooks/use-navigation-screen-actions.hook";
import { NavigationService } from "../../services";
import { MusicButton } from "./music-button";

interface MusicVolumeControlProps {
  value: number;
  focusId?: string;
  onChange: (volume: number) => void;
}

const STEP = 5;
const HOLD_DELAY_MS = 240;
const HOLD_REPEAT_MS = 55;
const AXIS_DEADZONE = 0.45;

function readVerticalGamepadDirection(): -1 | 0 | 1 {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of pads) {
    if (!pad || !pad.connected) continue;
    const up = Boolean(pad.buttons?.[12]?.pressed) || (pad.axes?.[1] ?? 0) < -AXIS_DEADZONE;
    const down = Boolean(pad.buttons?.[13]?.pressed) || (pad.axes?.[1] ?? 0) > AXIS_DEADZONE;
    if (up && !down) return 1;
    if (down && !up) return -1;
  }
  return 0;
}

export function MusicVolumeControl({
  value,
  focusId,
  onChange,
}: MusicVolumeControlProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;

  const close = useCallback(() => {
    setOpen(false);
    if (focusId) {
      requestAnimationFrame(() => {
        NavigationService.getInstance().setFocus(focusId);
      });
    }
  }, [focusId]);

  const adjustBy = useCallback((delta: number) => {
    const next = Math.max(0, Math.min(100, Math.round(valueRef.current + delta)));
    valueRef.current = next;
    onChangeRef.current(next);
  }, []);

  const noop = useCallback(() => {}, []);

  useNavigationScreenActions(
    open
      ? {
          press: { a: close, b: close },
          direction: {
            up: () => adjustBy(STEP),
            down: () => adjustBy(-STEP),
            left: noop,
            right: noop,
          },
        }
      : {}
  );

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!anchorRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    let raf = 0;
    let heldDir: -1 | 0 | 1 = 0;
    let heldSince = 0;
    let lastTick = 0;
    let keyDir: -1 | 0 | 1 = 0;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp") {
        event.preventDefault();
        keyDir = 1;
        adjustBy(STEP);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        keyDir = -1;
        adjustBy(-STEP);
      } else if (event.key === "Escape" || event.key === "Backspace" || event.key === "Enter") {
        event.preventDefault();
        close();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        keyDir = 0;
      }
    };

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);

    const poll = (now: number) => {
      const dir = keyDir || readVerticalGamepadDirection();
      if (dir !== 0) {
        if (dir !== heldDir) {
          heldDir = dir;
          heldSince = now;
          lastTick = now;
        } else if (now - heldSince >= HOLD_DELAY_MS && now - lastTick >= HOLD_REPEAT_MS) {
          lastTick = now;
          adjustBy(dir * STEP);
        }
      } else {
        heldDir = 0;
      }
      raf = requestAnimationFrame(poll);
    };

    raf = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [open, adjustBy, close]);

  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const Icon =
    clamped === 0
      ? SpeakerSlashIcon
      : clamped <= 50
        ? SpeakerLowIcon
        : SpeakerHighIcon;

  return (
    <div ref={anchorRef} className="bp-music-bottom-bar__volume-anchor">
      {open && (
        <div
          className="bp-music-volume-popover"
          role="dialog"
          aria-label="Volume da música"
        >
          <span className="bp-music-volume-popover__value">{clamped}%</span>
          <div className="bp-music-volume-popover__track">
            <input
              type="range"
              className="bp-music-volume-popover__slider"
              min={0}
              max={100}
              step={STEP}
              value={clamped}
              aria-label="Volume da música"
              onChange={(event) => onChange(Number(event.target.value))}
            />
          </div>
        </div>
      )}
      <MusicButton
        type="button"
        focusId={focusId}
        className={open ? "is-on" : ""}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Volume ${clamped}%`}
        aria-expanded={open}
        title={open ? "↑/↓ Ajustar · A/B Fechar" : `Volume (${clamped}%)`}
      >
        <Icon size={17} />
      </MusicButton>
    </div>
  );
}
