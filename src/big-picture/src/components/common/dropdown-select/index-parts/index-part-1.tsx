import { type ReactNode } from "react";
import type { FocusOverrides } from "../../../../services";

export const DROPDOWN_MENU_OFFSET = 8;

export const DROPDOWN_MIN_WIDTH = 220;

export const DROPDOWN_VIEWPORT_MARGIN = 16;

export const DROPDOWN_MAX_HEIGHT = 360;

export interface DropdownSelectOption<TValue extends string = string> {
  value: TValue;
  label: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
}

export interface DropdownSelectProps<TValue extends string = string> {
  label?: string;
  hideLabel?: boolean;
  iconOnly?: boolean;
  leadingIcon?: ReactNode;
  disabled?: boolean;
  value: TValue;
  options: Array<DropdownSelectOption<TValue>>;
  onValueChange: (value: TValue) => void;
  focusId?: string;
  focusNavigationOverrides?: FocusOverrides;
  className?: string;
  menuRegionId?: string;
  ariaLabel?: string;
}

export function getOptionKeySuffix(value: string) {
  return value.replaceAll(/[^a-z0-9_-]/gi, "-").toLowerCase();
}

export function hasRichOptionContent<TValue extends string = string>(
  option: DropdownSelectOption<TValue> | undefined
) {
  return Boolean(option?.icon || option?.description);
}

export function renderOptionContent<TValue extends string = string>(
  option: DropdownSelectOption<TValue> | undefined,
  fallbackLabel: ReactNode,
  {
    fallbackIcon,
  }: {
    fallbackIcon?: ReactNode;
  } = {}
) {
  if (!option) {
    return <span className="dropdown-select__value">{fallbackLabel}</span>;
  }

  const icon = option.icon ?? fallbackIcon;
  const isRich = hasRichOptionContent(option);

  if (!isRich) {
    return (
      <>
        {icon ? (
          <span className="dropdown-select__lead" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <span className="dropdown-select__value">{option.label}</span>
      </>
    );
  }

  return (
    <>
      {icon ? (
        <span className="dropdown-select__option-icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className="dropdown-select__option-content">
        <span className="dropdown-select__option-label">{option.label}</span>
        {option.description ? (
          <span className="dropdown-select__option-description">
            {option.description}
          </span>
        ) : null}
      </span>
    </>
  );
}
