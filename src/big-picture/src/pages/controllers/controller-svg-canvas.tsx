import type { LogicalGamepadBindings, SwitchButton } from "@types";
import {
  CONTROLLER_MODELS,
  type ConcreteControllerModelId,
} from "./controller-model-catalog";

interface ControllerSvgCanvasProps {
  modelId: ConcreteControllerModelId;
  logicalBindings: LogicalGamepadBindings;
  pressedElements: Set<string>;
  stickAxes: { lx: number; ly: number; rx: number; ry: number };
  listeningFor: SwitchButton | null;
  focusedTarget: SwitchButton | null;
}

export function ControllerSvgCanvas({
  modelId,
  logicalBindings,
  pressedElements,
  stickAxes,
  listeningFor,
  focusedTarget,
}: Readonly<ControllerSvgCanvasProps>) {
  const spec = CONTROLLER_MODELS[modelId];

  const isTargetPressed = (target: SwitchButton) => {
    const list = logicalBindings[target] ?? [];
    return list.some((phys) => pressedElements.has(phys));
  };

  const getFill = (target: SwitchButton, base = "#262a34") => {
    if (isTargetPressed(target)) return "#22c55e";
    if (listeningFor === target) return "#f59e0b";
    if (focusedTarget === target) return "#7c3aed";
    return base;
  };

  const getStroke = (target: SwitchButton) => {
    if (listeningFor === target) return "#fde68a";
    if (focusedTarget === target) return "#c4b5fd";
    if (isTargetPressed(target)) return "#86efac";
    return "rgba(255,255,255,0.22)";
  };

  const lStickX = (spec.isSymmetrical ? 168 : 118) + stickAxes.lx * 10;
  const lStickY = (spec.isSymmetrical ? 182 : 132) + stickAxes.ly * 10;
  const rStickX = 272 + stickAxes.rx * 10;
  const rStickY = 182 + stickAxes.ry * 10;
  const dpadCx = spec.isSymmetrical ? 114 : 158;
  const dpadCy = spec.isSymmetrical ? 132 : 184;

  const faceLabels =
    modelId === "dualsense" || modelId === "dualshock4"
      ? { n: "△", w: "□", e: "○", s: "✕" }
      : modelId === "switch_pro"
        ? { n: "X", w: "Y", e: "A", s: "B" }
        : { n: "Y", w: "X", e: "B", s: "A" };

  return (
    <div className="bp-remap-svg-wrap" aria-label={`Diagrama ${spec.label}`}>
      <svg viewBox="0 0 440 270" className="bp-remap-svg">
        {/* Triggers ZL / ZR */}
        <rect
          x="74" y="16" width="68" height="28" rx="8"
          fill={getFill("ZL", "#1d2028")} stroke={getStroke("ZL")} strokeWidth="2"
        />
        <text x="108" y="34" textAnchor="middle" className="bp-remap-svg__lbl">
          {modelId === "switch_pro" ? "ZL" : modelId === "dualsense" || modelId === "dualshock4" ? "L2" : "LT"}
        </text>

        <rect
          x="298" y="16" width="68" height="28" rx="8"
          fill={getFill("ZR", "#1d2028")} stroke={getStroke("ZR")} strokeWidth="2"
        />
        <text x="332" y="34" textAnchor="middle" className="bp-remap-svg__lbl">
          {modelId === "switch_pro" ? "ZR" : modelId === "dualsense" || modelId === "dualshock4" ? "R2" : "RT"}
        </text>

        {/* Bumpers L / R */}
        <rect
          x="78" y="48" width="64" height="18" rx="6"
          fill={getFill("L", "#222630")} stroke={getStroke("L")} strokeWidth="1.5"
        />
        <text x="110" y="61" textAnchor="middle" className="bp-remap-svg__sm">
          {modelId === "switch_pro" ? "L" : modelId === "dualsense" || modelId === "dualshock4" ? "L1" : "LB"}
        </text>

        <rect
          x="298" y="48" width="64" height="18" rx="6"
          fill={getFill("R", "#222630")} stroke={getStroke("R")} strokeWidth="1.5"
        />
        <text x="330" y="61" textAnchor="middle" className="bp-remap-svg__sm">
          {modelId === "switch_pro" ? "R" : modelId === "dualsense" || modelId === "dualshock4" ? "R1" : "RB"}
        </text>

        {/* Controller Body */}
        <path
          d="M 96 70 C 135 64, 305 64, 344 70 C 378 76, 398 118, 404 176 C 408 214, 392 248, 368 250 C 344 252, 326 226, 310 206 L 130 206 C 114 226, 96 252, 72 250 C 48 248, 32 214, 36 176 C 42 118, 62 76, 96 70 Z"
          fill="#1b1f27"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="2"
        />

        {/* Center System Buttons */}
        <circle cx="178" cy="108" r="10" fill={getFill("Minus")} stroke={getStroke("Minus")} strokeWidth="1.5" />
        <text x="178" y="112" textAnchor="middle" className="bp-remap-svg__sm">−</text>

        <circle cx="262" cy="108" r="10" fill={getFill("Plus")} stroke={getStroke("Plus")} strokeWidth="1.5" />
        <text x="262" y="112" textAnchor="middle" className="bp-remap-svg__sm">+</text>

        <rect x="192" y="128" width="18" height="18" rx="4" fill={getFill("Capture")} stroke={getStroke("Capture")} strokeWidth="1.5" />
        <text x="201" y="141" textAnchor="middle" className="bp-remap-svg__sm">⊡</text>

        <circle cx="239" cy="137" r="11" fill={getFill("Home")} stroke={getStroke("Home")} strokeWidth="1.5" />
        <text x="239" y="141" textAnchor="middle" className="bp-remap-svg__sm">⌂</text>

        {/* Left Stick */}
        <circle cx={spec.isSymmetrical ? 168 : 118} cy={spec.isSymmetrical ? 182 : 132} r="25" fill="#11141a" stroke="rgba(255,255,255,0.12)" />
        <circle cx={lStickX} cy={lStickY} r="17" fill={getFill("L3", "#2d323e")} stroke={getStroke("L3")} strokeWidth="2" />
        <text x={lStickX} y={lStickY + 3} textAnchor="middle" className="bp-remap-svg__sm">L3</text>

        {/* Right Stick */}
        <circle cx="272" cy="182" r="25" fill="#11141a" stroke="rgba(255,255,255,0.12)" />
        <circle cx={rStickX} cy={rStickY} r="17" fill={getFill("R3", "#2d323e")} stroke={getStroke("R3")} strokeWidth="2" />
        <text x={rStickX} y={rStickY + 3} textAnchor="middle" className="bp-remap-svg__sm">R3</text>

        {/* D-Pad */}
        <rect x={dpadCx - 9} y={dpadCy - 26} width="18" height="18" rx="3" fill={getFill("Up")} stroke={getStroke("Up")} strokeWidth="1.5" />
        <rect x={dpadCx - 9} y={dpadCy + 8} width="18" height="18" rx="3" fill={getFill("Down")} stroke={getStroke("Down")} strokeWidth="1.5" />
        <rect x={dpadCx - 26} y={dpadCy - 9} width="18" height="18" rx="3" fill={getFill("Left")} stroke={getStroke("Left")} strokeWidth="1.5" />
        <rect x={dpadCx + 8} y={dpadCy - 9} width="18" height="18" rx="3" fill={getFill("Right")} stroke={getStroke("Right")} strokeWidth="1.5" />

        {/* Face Buttons (N/W/E/S) */}
        <circle cx="324" cy="108" r="13" fill={getFill("X")} stroke={getStroke("X")} strokeWidth="2" />
        <text x="324" y="112" textAnchor="middle" className="bp-remap-svg__lbl">{faceLabels.n}</text>

        <circle cx="298" cy="134" r="13" fill={getFill("Y")} stroke={getStroke("Y")} strokeWidth="2" />
        <text x="298" y="138" textAnchor="middle" className="bp-remap-svg__lbl">{faceLabels.w}</text>

        <circle cx="350" cy="134" r="13" fill={getFill("A")} stroke={getStroke("A")} strokeWidth="2" />
        <text x="350" y="138" textAnchor="middle" className="bp-remap-svg__lbl">{faceLabels.e}</text>

        <circle cx="324" cy="160" r="13" fill={getFill("B")} stroke={getStroke("B")} strokeWidth="2" />
        <text x="324" y="164" textAnchor="middle" className="bp-remap-svg__lbl">{faceLabels.s}</text>
      </svg>
    </div>
  );
}
