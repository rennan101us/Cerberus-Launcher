import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Repeat, RotateCcw } from "lucide-react";
import cn from "classnames";
import type { SwitchButton } from "@types";
import { Button } from "@renderer/components";
import { MAC_KEYCODE_TO_LABEL } from "../controllers";
import "../controller-visual-diagram.scss";
import { detectInitialModel, MODEL_DEFINITIONS } from "./controller-visual-diagram-part-2";
import { CALLOUT_SPECS, PHYS_TO_SWITCH_PRO_BUTTON, BODY_NEW_CX, BODY_NEW_CY, BODY_SCALE, BODY_OLD_CX, BODY_OLD_CY, projectHotspot, SWITCH_ACTION_OPTIONS } from "./controller-visual-diagram-part-1";
import { renderControllerBodySvg } from "./controller-visual-diagram-part-3";
import type { ControllerVisualDiagramProps } from "./controller-visual-diagram-part-2";
import type { ControllerModelId } from "./controller-visual-diagram-part-1";

export function ControllerVisualDiagram({
  renderModelSelector,
  connectedGamepadName = null,
  gamepadBindings = {},
  analogDeadzone = 0.1,
  pressedElements = new Set(),
  stickAxes = { lx: 0, ly: 0, rx: 0, ry: 0 },
  listeningFor,
  onStartListening,
  onAssignPhysicalBinding,
  onSwapFaceButtons,
  onResetDefaults,
  isKeyboardMode = false,
  keyboardLabels,
  activeKeyboardMovement,
}: Readonly<ControllerVisualDiagramProps>) {
  const [modelId, setModelId] = useState<ControllerModelId>(() =>
    isKeyboardMode ? "switch_pro" : detectInitialModel(connectedGamepadName)
  );
  const [hoveredPhys, setHoveredPhys] = useState<string | null>(null);
  const [editingPhys, setEditingPhys] = useState<string | null>(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const modelDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        modelDropdownRef.current &&
        !modelDropdownRef.current.contains(event.target as Node)
      ) {
        setModelMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [modelMenuOpen]);

  const modelIndex = MODEL_DEFINITIONS.findIndex((m) => m.id === modelId);
  const currentModel = MODEL_DEFINITIONS[modelIndex] ?? MODEL_DEFINITIONS[0];

  const stickRadius = 25;
  const deadzoneRadius = Math.max(
    2,
    Math.min(stickRadius - 1, stickRadius * analogDeadzone)
  );

  const mappedCallouts = useMemo(() => {
    return CALLOUT_SPECS.map((spec) => {
      const hotspot = currentModel.hotspots[spec.phys];
      const mappedSwitch = isKeyboardMode
        ? PHYS_TO_SWITCH_PRO_BUTTON[spec.phys] ?? null
        : gamepadBindings[spec.phys] ?? null;
      return {
        ...spec,
        hotspot,
        mappedSwitch,
      };
    });
  }, [currentModel, gamepadBindings, isKeyboardMode]);

  const editingCallout = editingPhys
    ? (mappedCallouts.find((c) => c.phys === editingPhys) ?? null)
    : null;

  return (
    <div className="controller-diagram">
      <div className="controller-diagram__toolbar">
        {isKeyboardMode ? (
          <div className="controller-diagram__model-switcher">
            <span style={{ fontWeight: 600, fontSize: 13, color: "#fff", padding: "4px 8px" }}>
              Nintendo Switch Pro Controller (Mapeamento de Teclas &amp; Mouse)
            </span>
          </div>
        ) : renderModelSelector ? renderModelSelector(modelId, MODEL_DEFINITIONS.map((model) => ({ value: model.id, label: model.label })), setModelId) : (
          <div
            className="controller-diagram__model-switcher"
            ref={modelDropdownRef}
          >
            <div className="controller-diagram__model-dropdown">
              <button
                type="button"
                aria-label="Modelo do controle"
                aria-haspopup="listbox"
                aria-expanded={modelMenuOpen}
                className={cn("controller-diagram__model-trigger", {
                  "controller-diagram__model-trigger--open": modelMenuOpen,
                })}
                onClick={(e) => {
                  e.stopPropagation();
                  setModelMenuOpen((prev) => !prev);
                }}
              >
                <span>{currentModel.label}</span>
                <ChevronDown
                  size={16}
                  className="controller-diagram__model-chevron"
                />
              </button>

              {modelMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Modelos de controle"
                  className="controller-diagram__model-menu"
                >
                  {MODEL_DEFINITIONS.map((m) => {
                    const selected = m.id === modelId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={cn("controller-diagram__model-option", {
                          "controller-diagram__model-option--active": selected,
                        })}
                        onClick={(e) => {
                          e.stopPropagation();
                          setModelId(m.id);
                          setModelMenuOpen(false);
                        }}
                      >
                        <span className="controller-diagram__model-option-text">
                          <strong>{m.label}</strong>
                        </span>
                        {selected ? <Check size={15} /> : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="controller-diagram__toolbar-actions">
          {onSwapFaceButtons && (
            <Button
              theme="outline"
              onClick={onSwapFaceButtons}
              title="Alternar botões de face A/B e X/Y"
            >
              <Repeat size={14} /> Trocar A/B &amp; X/Y
            </Button>
          )}
          {onResetDefaults && (
            <Button
              theme="outline"
              onClick={onResetDefaults}
              title="Restaurar mapeamento padrão de fábrica"
            >
              <RotateCcw size={14} /> Restaurar Padrão
            </Button>
          )}
        </div>
      </div>

      <div className="controller-diagram__subtitle-row">
        <span>{isKeyboardMode ? "Mapeamento Direto Teclado ↔ Switch Pro Controller" : currentModel.subtitle}</span>
        <span>
          {isKeyboardMode
            ? "Clique em qualquer botão do controle ou nas teclas de movimento para remapear"
            : (connectedGamepadName
              ? `Conectado: ${connectedGamepadName}`
              : "Nenhum controle físico detectado — clique em qualquer ponto para remapear")}
        </span>
      </div>

      {isKeyboardMode && activeKeyboardMovement && (
        <div className="controller-diagram__movement-bar">
          <span className="controller-diagram__movement-title">
            Movimentação Analógica (Analógico Esquerdo / D-Pad):
          </span>
          <div className="controller-diagram__movement-pills">
            {(
              [
                { id: "move_up", label: "Cima ↑", code: activeKeyboardMovement.up },
                { id: "move_left", label: "Esquerda ←", code: activeKeyboardMovement.left },
                { id: "move_down", label: "Baixo ↓", code: activeKeyboardMovement.down },
                { id: "move_right", label: "Direita →", code: activeKeyboardMovement.right },
              ] as const
            ).map((item) => {
              const isListening = listeningFor === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cn("controller-diagram__movement-pill", {
                    "controller-diagram__movement-pill--listening": isListening,
                  })}
                  onClick={() => onStartListening(isListening ? null : item.id)}
                >
                  <span className="controller-diagram__movement-lbl">{item.label}</span>
                  <span className="controller-diagram__movement-val">
                    {isListening
                      ? "Pressione tecla..."
                      : (keyboardLabels?.[item.id] || (MAC_KEYCODE_TO_LABEL[item.code] || `#${item.code}`))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="controller-diagram__canvas-wrap">
        <svg
          viewBox="0 0 960 510"
          className="controller-diagram__svg"
          role="img"
          aria-label={`Diagrama interativo do controle ${currentModel.label}`}
        >
          {/* Scaled-down Controller Silhouette & Live Analog Sticks */}
          <g
            transform={`translate(${BODY_NEW_CX}, ${BODY_NEW_CY}) scale(${BODY_SCALE}) translate(${-BODY_OLD_CX}, ${-BODY_OLD_CY})`}
          >
            {renderControllerBodySvg(currentModel.id)}

            {/* Left & Right Live Analog Sticks with Deadzone Rings */}
            {[
              {
                key: "left",
                cx: currentModel.lStick.x,
                cy: currentModel.lStick.y,
                x: stickAxes.lx,
                y: stickAxes.ly,
              },
              {
                key: "right",
                cx: currentModel.rStick.x,
                cy: currentModel.rStick.y,
                x: stickAxes.rx,
                y: stickAxes.ry,
              },
            ].map((stick) => (
              <g key={stick.key} className="controller-diagram__stick">
                <circle
                  cx={stick.cx}
                  cy={stick.cy}
                  r={stickRadius}
                  className="controller-diagram__stick-well"
                />
                <circle
                  cx={stick.cx}
                  cy={stick.cy}
                  r={deadzoneRadius}
                  className="controller-diagram__stick-deadzone"
                />
                <circle
                  cx={stick.cx + stick.x * (stickRadius - 6)}
                  cy={stick.cy + stick.y * (stickRadius - 6)}
                  r={6}
                  className="controller-diagram__stick-dot"
                />
              </g>
            ))}
          </g>

          {/* Leader Lines (above artwork and sticks, below hotspots) */}
          {mappedCallouts.map((c) => {
            const isActive =
              hoveredPhys === c.phys ||
              editingPhys === c.phys ||
              pressedElements.has(c.phys) ||
              (listeningFor !== null && c.mappedSwitch === listeningFor);
            const projected = projectHotspot(c.hotspot.x, c.hotspot.y);
            const anchorX = c.side === "left" ? 256 : 704;
            const elbowX =
              c.side === "left"
                ? Math.min(projected.x - 14, anchorX + 32)
                : Math.max(projected.x + 14, anchorX - 32);
            const points = `${anchorX},${c.slotY} ${elbowX},${c.slotY} ${projected.x},${projected.y}`;

            return (
              <polyline
                key={`line-${c.phys}`}
                points={points}
                fill="none"
                className={cn("controller-diagram__leader", {
                  "controller-diagram__leader--active": isActive,
                  "controller-diagram__leader--pressed": pressedElements.has(
                    c.phys
                  ),
                })}
              />
            );
          })}

          {/* Interactive Hotspots on Controller */}
          {mappedCallouts.map((c) => {
            const isPressed = pressedElements.has(c.phys);
            const isHighlighted =
              hoveredPhys === c.phys ||
              editingPhys === c.phys ||
              (listeningFor !== null && c.mappedSwitch === listeningFor);
            const projected = projectHotspot(c.hotspot.x, c.hotspot.y);
            const r =
              c.phys.includes("Thumbstick") || c.phys.startsWith("dpad")
                ? 9
                : 10;

            return (
              <g
                key={`hs-${c.phys}`}
                className={cn("controller-diagram__hotspot", {
                  "controller-diagram__hotspot--active": isHighlighted,
                  "controller-diagram__hotspot--pressed": isPressed,
                })}
                onMouseEnter={() => setHoveredPhys(c.phys)}
                onMouseLeave={() =>
                  setHoveredPhys((cur) => (cur === c.phys ? null : cur))
                }
                onClick={() => {
                  setEditingPhys(c.phys);
                  if (c.mappedSwitch) {
                    onStartListening(c.mappedSwitch);
                  }
                }}
              >
                <circle
                  cx={projected.x}
                  cy={projected.y}
                  r={r}
                  className="controller-diagram__hotspot-ring"
                />
                <text
                  x={projected.x}
                  y={projected.y + 3}
                  textAnchor="middle"
                  className="controller-diagram__hotspot-chip"
                >
                  {c.hotspot.chip}
                </text>
              </g>
            );
          })}

          {/* Left & Right Callout Cards via foreignObject for sharp HTML pills */}
          {mappedCallouts.map((c) => {
            const x = c.side === "left" ? 8 : 704;
            const y = c.slotY - 22;
            const isPressed = pressedElements.has(c.phys);
            const isListening =
              listeningFor !== null && c.mappedSwitch === listeningFor;
            const isHighlighted =
              hoveredPhys === c.phys || editingPhys === c.phys || isListening;

            return (
              <foreignObject
                key={`card-${c.phys}`}
                x={x}
                y={y}
                width={248}
                height={44}
              >
                <button
                  type="button"
                  className={cn("controller-diagram__callout", {
                    "controller-diagram__callout--active": isHighlighted,
                    "controller-diagram__callout--pressed": isPressed,
                    "controller-diagram__callout--listening": isListening,
                  })}
                  onMouseEnter={() => setHoveredPhys(c.phys)}
                  onMouseLeave={() =>
                    setHoveredPhys((cur) => (cur === c.phys ? null : cur))
                  }
                  onClick={() => {
                    setEditingPhys(c.phys);
                    if (c.mappedSwitch) {
                      onStartListening(c.mappedSwitch);
                    }
                  }}
                >
                  <span className="controller-diagram__callout-phys">
                    {c.title}
                  </span>
                  <span className="controller-diagram__callout-action">
                    {isListening
                      ? "Pressione..."
                      : isKeyboardMode && keyboardLabels
                        ? (keyboardLabels[c.mappedSwitch ?? ""] || "Livre")
                        : (c.mappedSwitch ?? "Livre")}
                  </span>
                </button>
              </foreignObject>
            );
          })}
        </svg>
      </div>

      {/* Inline Quick Remap Bar when user clicks any input */}
      {editingCallout && (
        <div className="controller-diagram__remap-bar">
          <div className="controller-diagram__remap-info">
            <strong>
              {editingCallout.title} {isKeyboardMode ? `(Botão Switch: ${editingCallout.mappedSwitch})` : `(${currentModel.label})`}
            </strong>
            <span>
              {isKeyboardMode
                ? (listeningFor
                    ? `Pressione qualquer tecla no seu teclado para mapear para o botão "${editingCallout.mappedSwitch}"...`
                    : `Atualmente mapeado para: ${keyboardLabels?.[editingCallout.mappedSwitch ?? ""] || "Nenhuma tecla"}. Clique em "Capturar Tecla" para alterar.`)
                : (listeningFor
                    ? `Pressione um botão no controle para atribuir a "${listeningFor}" ou escolha diretamente ao lado:`
                    : "Escolha qual botão Switch este input deve acionar:")}
            </span>
          </div>

          <div className="controller-diagram__remap-controls">
            {!isKeyboardMode && (
              <select
                className="controller-diagram__remap-select"
                value={editingCallout.mappedSwitch ?? ""}
                onChange={(e) => {
                  const nextBtn = e.target.value as SwitchButton;
                  if (!nextBtn) return;
                  onAssignPhysicalBinding?.(editingCallout.phys, nextBtn);
                  onStartListening(null);
                }}
              >
                {SWITCH_ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <Button
              theme="outline"
              onClick={() => {
                if (editingCallout.mappedSwitch) {
                  onStartListening(
                    listeningFor === editingCallout.mappedSwitch
                      ? null
                      : editingCallout.mappedSwitch
                  );
                }
              }}
            >
              {listeningFor === editingCallout.mappedSwitch
                ? "Cancelar captura"
                : isKeyboardMode
                  ? "Capturar Tecla"
                  : "Capturar do Controle"}
            </Button>

            <Button
              theme="outline"
              onClick={() => {
                setEditingPhys(null);
                onStartListening(null);
              }}
            >
              Fechar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
