import type { SwitchButton } from "@types";
import { DropdownSelect } from "../../components";
import {
  formatPhysicalLabel,
  type ConcreteControllerModelId,
} from "./controller-model-catalog";

interface ControllerMappingRowProps {
  focusId: string;
  target: SwitchButton;
  title: string;
  side: "left" | "right";
  assignedPhysicals: string[];
  physicalUsageCounts: Record<string, number>;
  physicalOptions: Array<{ value: string; label: string }>;
  modelId: ConcreteControllerModelId;
  isListening: boolean;
  isPressed: boolean;
  focusNavigationOverrides?: {
    up?: { type: "item"; itemId: string };
    down?: { type: "item"; itemId: string };
    left?: { type: "item"; itemId: string };
    right?: { type: "item"; itemId: string };
  };
  onFocusTarget: (target: SwitchButton) => void;
  onStartListen: (target: SwitchButton) => void;
  onSelectPhysical: (target: SwitchButton, physical: string) => void;
}

export function ControllerMappingRow({
  focusId,
  target,
  title,
  side,
  assignedPhysicals,
  physicalUsageCounts,
  physicalOptions,
  modelId,
  isListening,
  isPressed,
  focusNavigationOverrides,
  onFocusTarget,
  onStartListen,
  onSelectPhysical,
}: Readonly<ControllerMappingRowProps>) {
  const primaryPhys = assignedPhysicals[0] ?? "none";
  const sharedCount = primaryPhys !== "none" ? (physicalUsageCounts[primaryPhys] ?? 0) : 0;
  const extraCount = Math.max(0, assignedPhysicals.length - 1);

  const badgeText = isListening
    ? "Pressione um botão..."
    : assignedPhysicals.length === 0
      ? "Nenhum"
      : extraCount > 0
        ? `${formatPhysicalLabel(primaryPhys, modelId)} +${extraCount}`
        : formatPhysicalLabel(primaryPhys, modelId);

  return (
    <div
      className={`bp-remap-row bp-remap-row--${side}${isListening ? " is-listening" : ""}${isPressed ? " is-pressed" : ""}`}
      onMouseEnter={() => onFocusTarget(target)}
    >
      <div className="bp-remap-row__title">
        <span>{title}</span>
        {sharedCount > 1 ? (
          <span
            className="bp-remap-row__shared-badge"
            title={`Botão físico compartilhado por ${sharedCount} ações`}
          >
            ×{sharedCount}
          </span>
        ) : null}
      </div>

      <div className="bp-remap-row__controls">
        <DropdownSelect
          focusId={focusId}
          ariaLabel={`Mapear ${title}`}
          value={primaryPhys}
          options={physicalOptions}
          onValueChange={(nextPhys) => onSelectPhysical(target, nextPhys)}
          focusNavigationOverrides={focusNavigationOverrides}
        />
        <button
          type="button"
          className="bp-remap-row__capture-btn"
          title={`Capturar botão físico para ${title} (${badgeText})`}
          onClick={() => onStartListen(target)}
        >
          {isListening ? "..." : "●"}
        </button>
      </div>
    </div>
  );
}
