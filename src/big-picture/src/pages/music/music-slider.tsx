import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { FocusItem } from "../../components/common/focus-item";
import { useNavigationScreenActions } from "../../hooks/use-navigation-screen-actions.hook";
import { MusicFocusLockContext } from "./music-button";

interface MusicSliderProps {
  "aria-label": string;
  className?: string;
  focusId?: string;
  disabled?: boolean;
  orientation?: "horizontal" | "vertical";
  style?: React.CSSProperties;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

const HOLD_DELAY_MS = 240;
const HOLD_REPEAT_MS = 55;
const AXIS_DEADZONE = 0.45;

function readGamepadDirection(orientation: "horizontal" | "vertical"): -1 | 0 | 1 {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of pads) {
    if (!pad || !pad.connected) continue;
    if (orientation === "vertical") {
      const up = Boolean(pad.buttons?.[12]?.pressed) || (pad.axes?.[1] ?? 0) < -AXIS_DEADZONE;
      const down = Boolean(pad.buttons?.[13]?.pressed) || (pad.axes?.[1] ?? 0) > AXIS_DEADZONE;
      if (up && !down) return 1;
      if (down && !up) return -1;
    } else {
      const left = Boolean(pad.buttons?.[14]?.pressed) || (pad.axes?.[0] ?? 0) < -AXIS_DEADZONE;
      const right = Boolean(pad.buttons?.[15]?.pressed) || (pad.axes?.[0] ?? 0) > AXIS_DEADZONE;
      if (right && !left) return 1;
      if (left && !right) return -1;
    }
  }
  return 0;
}

export function MusicSlider({
  onChange,
  focusId,
  step,
  orientation = "horizontal",
  ...props
}: MusicSliderProps) {
  const [editing, setEditing] = useState(false);
  const valueRef = useRef(props.value);
  const onChangeRef = useRef(onChange);
  valueRef.current = props.value;
  onChangeRef.current = onChange;

  const adjustBy = useCallback(
    (delta: number) => {
      const next = Math.max(props.min, Math.min(props.max, valueRef.current + delta));
      valueRef.current = next;
      onChangeRef.current(next);
    },
    [props.min, props.max]
  );

  const adjust = (delta: number) => () => adjustBy(delta);
  const noop = () => {};

  useNavigationScreenActions(
    editing
      ? {
          press: { b: () => setEditing(false) },
          direction:
            orientation === "vertical"
              ? { up: adjust(step), down: adjust(-step), left: noop, right: noop }
              : { left: adjust(-step), right: adjust(step), up: noop, down: noop },
        }
      : {}
  );

  useEffect(() => {
    if (!editing) return;
    let raf = 0;
    let heldDir: -1 | 0 | 1 = 0;
    let heldSince = 0;
    let lastTick = 0;
    let keyDir: -1 | 0 | 1 = 0;

    const onKeyDown = (event: KeyboardEvent) => {
      if (orientation === "vertical") {
        if (event.key === "ArrowUp") keyDir = 1;
        else if (event.key === "ArrowDown") keyDir = -1;
      } else {
        if (event.key === "ArrowRight") keyDir = 1;
        else if (event.key === "ArrowLeft") keyDir = -1;
      }
      if (event.key === "Escape" || event.key === "Backspace") {
        event.preventDefault();
        setEditing(false);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (
        (orientation === "vertical" && (event.key === "ArrowUp" || event.key === "ArrowDown")) ||
        (orientation === "horizontal" && (event.key === "ArrowLeft" || event.key === "ArrowRight"))
      ) {
        keyDir = 0;
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);

    const poll = (now: number) => {
      const dir = keyDir || readGamepadDirection(orientation);
      if (dir !== 0) {
        if (dir !== heldDir) {
          heldDir = dir;
          heldSince = now;
          lastTick = now;
        } else if (now - heldSince >= HOLD_DELAY_MS && now - lastTick >= HOLD_REPEAT_MS) {
          lastTick = now;
          adjustBy(dir * step);
        }
      } else {
        heldDir = 0;
      }
      raf = requestAnimationFrame(poll);
    };

    raf = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [editing, orientation, step, adjustBy]);

  const focusLocked = useContext(MusicFocusLockContext);

  return (
    <FocusItem
      id={focusId}
      asChild
      navigationState={props.disabled || focusLocked ? "disabled" : "active"}
      actions={{ primary: () => setEditing((active) => !active) }}
    >
      <input
        {...props}
        type="range"
        data-music-adjusting={editing || undefined}
        title={
          editing
            ? orientation === "vertical"
              ? "↑/↓ Ajustar · A/B Concluir"
              : "←/→ Ajustar · A/B Concluir"
            : "A Ajustar"
        }
        onBlur={() => setEditing(false)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </FocusItem>
  );
}
