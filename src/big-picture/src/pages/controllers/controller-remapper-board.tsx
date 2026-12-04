import { useEffect, useMemo, useState } from "react";
import {
  ArrowCounterClockwiseIcon,
  ArrowsLeftRightIcon,
} from "@phosphor-icons/react";
import { useGamepadRemapCaptureStore } from "../../stores/gamepad-remap-capture.store";
import type {
  ControllerModelId,
  LogicalGamepadBindings,
  SwitchButton,
} from "@types";
import {
  Button,
  DropdownSelect,
  HorizontalFocusGroup,
  Typography,
  VerticalFocusGroup,
} from "../../components";
import { countPhysicalUsage } from "../../helpers/gamepad-remap";
import {
  CONTROLLER_MODELS,
  getAllPhysicalOptions,
  LEFT_COLUMN_BUTTONS,
  MODEL_SELECTOR_OPTIONS,
  resolveControllerModel,
  RIGHT_COLUMN_BUTTONS,
} from "./controller-model-catalog";
import { ControllerMappingRow } from "./controller-mapping-row";
import { ControllerSvgCanvas } from "./controller-svg-canvas";

interface ControllerRemapperBoardProps {
  selectedModel: ControllerModelId | undefined;
  connectedGamepadName: string | null;
  logicalBindings: LogicalGamepadBindings;
  pressedElements: Set<string>;
  stickAxes: { lx: number; ly: number; rx: number; ry: number };
  listeningFor: SwitchButton | null;
  onChangeModel: (model: ControllerModelId) => void;
  onStartListen: (target: SwitchButton) => void;
  onSelectPhysical: (target: SwitchButton, physical: string) => void;
  onSwapFaceButtons: () => void;
  onResetDefaults: () => void;
}

export function ControllerRemapperBoard({
  selectedModel,
  connectedGamepadName,
  logicalBindings,
  pressedElements,
  stickAxes,
  listeningFor,
  onChangeModel,
  onStartListen,
  onSelectPhysical,
  onSwapFaceButtons,
  onResetDefaults,
}: Readonly<ControllerRemapperBoardProps>) {
  const [focusedTarget, setFocusedTarget] = useState<SwitchButton | null>(null);
  const concreteModel = resolveControllerModel(selectedModel, connectedGamepadName);
  const spec = CONTROLLER_MODELS[concreteModel];

  const usageCounts = useMemo(
    () => countPhysicalUsage(logicalBindings),
    [logicalBindings]
  );

  const extraDetected = useMemo(() => {
    const keys: string[] = [];
    for (const list of Object.values(logicalBindings)) {
      if (Array.isArray(list)) keys.push(...list);
    }
    for (const p of pressedElements) keys.push(p);
    return keys;
  }, [logicalBindings, pressedElements]);

  const physicalOptions = useMemo(
    () => getAllPhysicalOptions(concreteModel, extraDetected),
    [concreteModel, extraDetected]
  );

  const [testFocusLocked, setTestFocusLocked] = useState(false);

  useEffect(() => {
    if (!testFocusLocked) return;
    useGamepadRemapCaptureStore.getState().setCapturing(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTestFocusLocked(false);
      }
    };
    globalThis.window.addEventListener("keydown", onKeyDown);
    return () => {
      globalThis.window.removeEventListener("keydown", onKeyDown);
      useGamepadRemapCaptureStore.getState().setCapturing(false);
    };
  }, [testFocusLocked]);

  return (
    <div
      className="bp-remap-board"
      style={
        testFocusLocked
          ? {
              borderColor: "#ffffff",
              boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.45)",
            }
          : undefined
      }
    >
      <div className="bp-remap-board__top">
        <div>
          <Typography variant="h4">Mapeamento Livre de Botões</Typography>
          <Typography color="secondary" variant="body">
            {testFocusLocked
              ? "Modo de teste travado: aperte qualquer botão do controle livremente sem sair da tela. Clique em Concluir Teste (ou Esc) para voltar."
              : "Escolha qualquer botão físico no seletor ou ative o Modo de Teste para testar todos os botões sem sair da tela."}
          </Typography>
        </div>
        <HorizontalFocusGroup regionId="bp-remap-quick-actions" asChild>
          <div className="bp-remap-board__quick">
            <Button
              focusId="bp-remap-test-lock-btn"
              variant={testFocusLocked ? "primary" : "secondary"}
              size="small"
              onClick={() => setTestFocusLocked((prev) => !prev)}
              focusNavigationOverrides={{
                right: { type: "item", itemId: "bp-remap-model-select" },
                down: {
                  type: "item",
                  itemId: `bp-remap-left-${LEFT_COLUMN_BUTTONS[0]}`,
                },
              }}
            >
              {testFocusLocked ? "Concluir Teste (Sair)" : "Testar Botões (Foco)"}
            </Button>
            <DropdownSelect
              focusId="bp-remap-model-select"
              ariaLabel="Modelo do controle"
              value={selectedModel ?? "auto"}
              options={MODEL_SELECTOR_OPTIONS}
              onValueChange={(v) => onChangeModel(v as ControllerModelId)}
              focusNavigationOverrides={{
                right: { type: "item", itemId: "bp-remap-swap-btn" },
                down: { type: "item", itemId: `bp-remap-left-${LEFT_COLUMN_BUTTONS[0]}` },
              }}
            />
            <Button
              focusId="bp-remap-swap-btn"
              variant="secondary"
              size="small"
              icon={<ArrowsLeftRightIcon size={15} />}
              onClick={onSwapFaceButtons}
              focusNavigationOverrides={{
                left: { type: "item", itemId: "bp-remap-model-select" },
                right: { type: "item", itemId: "bp-remap-reset-btn" },
                down: { type: "item", itemId: `bp-remap-right-${RIGHT_COLUMN_BUTTONS[0]}` },
              }}
            >
              Inverter A↔B e X↔Y
            </Button>
            <Button
              focusId="bp-remap-reset-btn"
              variant="secondary"
              size="small"
              icon={<ArrowCounterClockwiseIcon size={15} />}
              onClick={onResetDefaults}
              focusNavigationOverrides={{
                left: { type: "item", itemId: "bp-remap-swap-btn" },
                down: { type: "item", itemId: `bp-remap-right-${RIGHT_COLUMN_BUTTONS[0]}` },
              }}
            >
              Restaurar
            </Button>
          </div>
        </HorizontalFocusGroup>
      </div>

      <div className="bp-remap-board__grid">
        {/* Left Callout Column */}
        <VerticalFocusGroup regionId="bp-remap-left-col" asChild>
          <div className="bp-remap-col bp-remap-col--left">
            {LEFT_COLUMN_BUTTONS.map((target, idx) => {
              const assigned = logicalBindings[target] ?? [];
              const isPressed = assigned.some((p) => pressedElements.has(p));
              const upId =
                idx === 0
                  ? "bp-remap-model-select"
                  : `bp-remap-left-${LEFT_COLUMN_BUTTONS[idx - 1]}`;
              const downId =
                idx < LEFT_COLUMN_BUTTONS.length - 1
                  ? `bp-remap-left-${LEFT_COLUMN_BUTTONS[idx + 1]}`
                  : undefined;
              const rightTarget = RIGHT_COLUMN_BUTTONS[idx] ?? RIGHT_COLUMN_BUTTONS[0];

              return (
                <ControllerMappingRow
                  key={target}
                  focusId={`bp-remap-left-${target}`}
                  target={target}
                  title={spec.logicalTitles[target]}
                  side="left"
                  assignedPhysicals={assigned}
                  physicalUsageCounts={usageCounts}
                  physicalOptions={physicalOptions}
                  modelId={concreteModel}
                  isListening={listeningFor === target}
                  isPressed={isPressed}
                  focusNavigationOverrides={{
                    up: { type: "item", itemId: upId },
                    down: downId ? { type: "item", itemId: downId } : undefined,
                    right: { type: "item", itemId: `bp-remap-right-${rightTarget}` },
                  }}
                  onFocusTarget={setFocusedTarget}
                  onStartListen={onStartListen}
                  onSelectPhysical={onSelectPhysical}
                />
              );
            })}
          </div>
        </VerticalFocusGroup>

        {/* Center Interactive Controller Vector */}
        <div className="bp-remap-center">
          <div className="bp-remap-center__meta">
            <strong>{spec.label}</strong>
            <span>{spec.subtitle}</span>
          </div>
          <ControllerSvgCanvas
            modelId={concreteModel}
            logicalBindings={logicalBindings}
            pressedElements={pressedElements}
            stickAxes={stickAxes}
            listeningFor={listeningFor}
            focusedTarget={focusedTarget}
          />
        </div>

        {/* Right Callout Column */}
        <VerticalFocusGroup regionId="bp-remap-right-col" asChild>
          <div className="bp-remap-col bp-remap-col--right">
            {RIGHT_COLUMN_BUTTONS.map((target, idx) => {
              const assigned = logicalBindings[target] ?? [];
              const isPressed = assigned.some((p) => pressedElements.has(p));
              const upId =
                idx === 0
                  ? "bp-remap-swap-btn"
                  : `bp-remap-right-${RIGHT_COLUMN_BUTTONS[idx - 1]}`;
              const downId =
                idx < RIGHT_COLUMN_BUTTONS.length - 1
                  ? `bp-remap-right-${RIGHT_COLUMN_BUTTONS[idx + 1]}`
                  : undefined;
              const leftTarget = LEFT_COLUMN_BUTTONS[idx] ?? LEFT_COLUMN_BUTTONS[0];

              return (
                <ControllerMappingRow
                  key={target}
                  focusId={`bp-remap-right-${target}`}
                  target={target}
                  title={spec.logicalTitles[target]}
                  side="right"
                  assignedPhysicals={assigned}
                  physicalUsageCounts={usageCounts}
                  physicalOptions={physicalOptions}
                  modelId={concreteModel}
                  isListening={listeningFor === target}
                  isPressed={isPressed}
                  focusNavigationOverrides={{
                    up: { type: "item", itemId: upId },
                    down: downId ? { type: "item", itemId: downId } : undefined,
                    left: { type: "item", itemId: `bp-remap-left-${leftTarget}` },
                  }}
                  onFocusTarget={setFocusedTarget}
                  onStartListen={onStartListen}
                  onSelectPhysical={onSelectPhysical}
                />
              );
            })}
          </div>
        </VerticalFocusGroup>
      </div>
    </div>
  );
}
