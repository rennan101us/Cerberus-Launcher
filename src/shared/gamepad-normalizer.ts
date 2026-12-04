/**
 * Normalizes non-standard Web Gamepad API devices (notably the 8BitDo Ultimate MGX
 * `0x2DC8:0x200B` on macOS Electron/Chromium) into the W3C "standard" Gamepad layout.
 *
 * Verified live on 8BitDo Ultimate MGX (VID 0x2DC8, PID 0x200B, HID BLE):
 *   Raw buttons: 0=A, 1=B, 2=P1, 3=X, 4=Y, 5=P2, 6=LB, 7=RB, 8=LT, 9=RT,
 *                10=View/Options, 11=Menu/Start, 12=Home, 13=L3, 14=R3
 *   Raw axes (Chromium IOKit): 0=LX, 1=LY, 2=RX(Z), 5=RY(Rz) [or 3 if compact],
 *                last axis (index 9 when >=7 axes) = Hat Switch (D-Pad)
 */

const IDLE_BUTTON: GamepadButton = Object.freeze({
  pressed: false,
  touched: false,
  value: 0,
});

function makeDigitalButton(pressed: boolean): GamepadButton {
  return {
    pressed,
    touched: pressed,
    value: pressed ? 1 : 0,
  };
}

export function is8BitDoUltimateMgxId(id: string | undefined | null): boolean {
  if (!id) return false;
  const lower = id.toLowerCase();
  return (
    (lower.includes("8bitdo") && lower.includes("mgx")) ||
    /vendor:\s*2dc8\b.*product:\s*200b\b/i.test(id) ||
    /2dc8[-:_]200b/i.test(id)
  );
}

export interface DecodedHatDpad {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

/**
 * Decodes Chromium's normalized Hat Switch axis value (0..7 mapped to [-1, +1],
 * with neutral/null state > 1.1) into cardinal D-Pad booleans.
 */
export function decodeChromiumHatSwitch(value: number | undefined): DecodedHatDpad {
  if (
    value === undefined ||
    Number.isNaN(value) ||
    value > 1.1 ||
    value < -1.1
  ) {
    return { up: false, down: false, left: false, right: false };
  }

  const hat = Math.round(((value + 1) / 2) * 7);
  if (hat < 0 || hat > 7) {
    return { up: false, down: false, left: false, right: false };
  }

  // Valid Chromium 8-way hat steps are strictly -1 + (hat * 2/7).
  // Reject neutral/uninitialized 0.0 (which lies halfway between -1/7 and +1/7)
  // and any other non-hat analog axis value.
  const expectedStep = (hat / 3.5) - 1;
  if (Math.abs(value - expectedStep) > 0.08) {
    return { up: false, down: false, left: false, right: false };
  }

  return {
    up: hat === 7 || hat === 0 || hat === 1,
    right: hat === 1 || hat === 2 || hat === 3,
    down: hat === 3 || hat === 4 || hat === 5,
    left: hat === 5 || hat === 6 || hat === 7,
  };
}

function readRawButton(
  buttons: readonly GamepadButton[],
  index: number
): GamepadButton {
  const btn = buttons[index];
  if (!btn) return IDLE_BUTTON;
  return {
    pressed: Boolean(btn.pressed),
    touched: Boolean(btn.touched ?? btn.pressed),
    value: typeof btn.value === "number" ? btn.value : btn.pressed ? 1 : 0,
  };
}

/**
 * Normalizes a single Gamepad into W3C "standard" layout when it is a known
 * non-standard HID device (such as 8BitDo Ultimate MGX on macOS Chromium/Electron).
 */
export function normalizeGamepad(pad: Gamepad): Gamepad {
  if (pad.mapping === "standard" || !is8BitDoUltimateMgxId(pad.id)) {
    return pad;
  }

  const rawButtons = pad.buttons ?? [];
  const rawAxes = pad.axes ?? [];

  // Chromium macOS IOKit places Hat Switch on axis 9 for 10-axis HID reports.
  // Avoid misreading shorter reports' unused axes or resting triggers (-1.0) as D-Pad UP.
  const hatValue = rawAxes.length >= 10 ? rawAxes[9] : undefined;
  const dpad = decodeChromiumHatSwitch(hatValue);

  const normalizedButtons: GamepadButton[] = [
    readRawButton(rawButtons, 0), // 0: A (South)
    readRawButton(rawButtons, 1), // 1: B (East)
    readRawButton(rawButtons, 3), // 2: X (West) — raw 2 is P1
    readRawButton(rawButtons, 4), // 3: Y (North)
    readRawButton(rawButtons, 6), // 4: LB — raw 5 is P2
    readRawButton(rawButtons, 7), // 5: RB
    readRawButton(rawButtons, 8), // 6: LT
    readRawButton(rawButtons, 9), // 7: RT
    readRawButton(rawButtons, 10), // 8: View / Back / Options
    readRawButton(rawButtons, 11), // 9: Menu / Start
    readRawButton(rawButtons, 13), // 10: L3
    readRawButton(rawButtons, 14), // 11: R3
    makeDigitalButton(dpad.up), // 12: D-Pad Up
    makeDigitalButton(dpad.down), // 13: D-Pad Down
    makeDigitalButton(dpad.left), // 14: D-Pad Left
    makeDigitalButton(dpad.right), // 15: D-Pad Right
    readRawButton(rawButtons, 12), // 16: Home / Guide
    readRawButton(rawButtons, 2), // 17: Back Paddle P1
    readRawButton(rawButtons, 5), // 18: Back Paddle P2
  ];

  // Chromium macOS IOKit maps Usage 0x30(X)->0, 0x31(Y)->1, 0x32(Z)->2, 0x35(Rz)->5.
  // Fall back to index 3 if a compact 4-axis report is received.
  const lx = rawAxes[0] ?? 0;
  const ly = rawAxes[1] ?? 0;
  const rx = rawAxes[2] ?? 0;
  const rawRy = rawAxes.length >= 6 ? (rawAxes[5] ?? 0) : (rawAxes[3] ?? 0);
  // Guard compact reports where axis 3 is a resting analog trigger at -1.0
  const ry = rawAxes.length < 6 && Math.abs(rawRy + 1) < 0.02 ? 0 : rawRy;

  return {
    id: pad.id,
    index: pad.index,
    connected: pad.connected,
    timestamp: pad.timestamp,
    mapping: "standard",
    axes: [lx, ly, rx, ry],
    buttons: normalizedButtons,
    vibrationActuator: pad.vibrationActuator,
  } as Gamepad;
}

export function getNormalizedGamepads(): Array<Gamepad | null> {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
    return [];
  }
  const raw = navigator.getGamepads() ?? [];
  return Array.from(raw, (pad) => (pad ? normalizeGamepad(pad) : null));
}
