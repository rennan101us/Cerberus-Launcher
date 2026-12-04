import "./styles.scss";

import cn from "classnames";
import { useId, type ReactNode } from "react";

import type { FocusOverrides } from "../../../services";
import { FocusItem } from "../focus-item";
import { HorizontalFocusGroup } from "../horizontal-focus-group";

export interface SegmentedControlOption<TValue extends string = string> {
  value: TValue;
  label: ReactNode;
}

export interface SegmentedControlProps<TValue extends string = string> {
  label?: string;
  ariaLabel?: string;
  value: TValue;
  options: SegmentedControlOption<TValue>[];
  disabled?: boolean;
  focusId: string;
  navigationOrder?: number;
  navigationOverrides?: FocusOverrides;
  onValueChange: (value: TValue) => void;
}

export function SegmentedControl<TValue extends string = string>({
  label,
  ariaLabel,
  value,
  options,
  disabled = false,
  focusId,
  navigationOrder,
  navigationOverrides,
  onValueChange,
}: Readonly<SegmentedControlProps<TValue>>) {
  const labelId = useId();
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );

  const select = (index: number) => {
    const option = options[index];
    if (!option || disabled || option.value === value) return;
    onValueChange(option.value);
  };

  return (
    <div
      className={cn("segmented-control", {
        "segmented-control--disabled": disabled,
      })}
    >
      {label ? (
        <span id={labelId} className="segmented-control__label">
          {label}
        </span>
      ) : null}

      <HorizontalFocusGroup
        regionId={focusId}
        navigationOrder={navigationOrder}
        navigationOverrides={navigationOverrides}
        asChild
      >
        <div
          className="segmented-control__track"
          role="radiogroup"
          aria-labelledby={label ? labelId : undefined}
          aria-label={label ? undefined : ariaLabel}
          aria-disabled={disabled}
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;

            return (
              <FocusItem
                key={option.value}
                id={`${focusId}--${option.value}`}
                navigationState={disabled ? "disabled" : "active"}
                actions={{ primary: () => select(index) }}
                asChild
              >
                <button
                  type="button"
                  role="radio"
                  tabIndex={-1}
                  aria-checked={isSelected}
                  disabled={disabled}
                  className={cn("segmented-control__option", {
                    "segmented-control__option--selected": isSelected,
                  })}
                  onClick={() => select(index)}
                >
                  <span className="segmented-control__text">
                    {option.label}
                  </span>
                </button>
              </FocusItem>
            );
          })}
        </div>
      </HorizontalFocusGroup>
    </div>
  );
}
