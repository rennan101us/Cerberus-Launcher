import { createPortal } from "react-dom";
import type { Ref } from "react";
import { MODAL_OWNED_OVERLAY_ATTRIBUTE } from "../../../../common/modal";
import type { SelectPickerState } from "./embedded-desktop-panel-part-1";

interface EmbeddedSelectPickerProps {
  selectPicker: SelectPickerState;
  pickerListRef: Ref<HTMLDivElement>;
  onCancel: () => void;
  onConfirm: (index: number) => void;
  onHighlight: (index: number) => void;
}

export function EmbeddedSelectPicker({
  selectPicker,
  pickerListRef,
  onCancel,
  onConfirm,
  onHighlight,
}: Readonly<EmbeddedSelectPickerProps>) {
  const root = document.getElementById("big-picture") ?? document.body;
  return createPortal(
    <div
      className="bp-embedded-select-picker__backdrop"
      {...{ [MODAL_OWNED_OVERLAY_ATTRIBUTE]: "" }}
      role="dialog"
      aria-modal="true"
      aria-label={selectPicker.label}
      onClick={() => onCancel()}
    >
      <div
        className="bp-embedded-select-picker__card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bp-embedded-select-picker__header">
          <span className="bp-embedded-select-picker__title">
            {selectPicker.label}
          </span>
          <span className="bp-embedded-select-picker__hint">
            ↑/↓ escolhe · A confirma · B cancela
          </span>
        </div>
        <div
          ref={pickerListRef}
          className="bp-embedded-select-picker__list"
        >
          {selectPicker.options.map((opt, idx) => {
            const isHighlighted = idx === selectPicker.highlightedIndex;
            const isSelected = opt.value === selectPicker.selectEl.value;
            return (
              <button
                key={`${opt.value}-${idx}`}
                type="button"
                data-option-index={idx}
                disabled={opt.disabled}
                className={[
                  "bp-embedded-select-picker__option",
                  isHighlighted
                    ? "bp-embedded-select-picker__option--highlighted"
                    : "",
                  isSelected
                    ? "bp-embedded-select-picker__option--selected"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onMouseEnter={() => onHighlight(idx)}
                onClick={() => onConfirm(idx)}
              >
                <span>{opt.label}</span>
                {isSelected && (
                  <span className="bp-embedded-select-picker__check">✓</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    root
  );
}
