import { type ReactNode } from "react";

export interface EmbeddedDesktopPanelProps {
  focusId: string;
  actionLabel?: string;
  helperText?: string;
  children: ReactNode;
}

export const FOCUSABLE_SELECTOR = [
  "button:not(:disabled)",
  "a[href]",
  'input:not(:disabled):not([type="hidden"])',
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  '[role="button"]:not([aria-disabled="true"])',
  '[tabindex="0"]:not(:disabled)',
  "summary",
].join(", ");

export function getVisibleFocusableElements(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  const all = Array.from(
    root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  );
  return all.filter((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = globalThis.window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  });
}

export function getActivePortalModal(): HTMLElement | null {
  const portals = Array.from(
    document.querySelectorAll<HTMLElement>(
      ".modal[data-hydra-dialog]:not(.modal--closing)"
    )
  ).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  return portals.at(-1) ?? null;
}

export interface SelectPickerState {
  selectEl: HTMLSelectElement;
  label: string;
  options: Array<{ value: string; label: string; disabled: boolean }>;
  highlightedIndex: number;
}

export function applySelectValue(sel: HTMLSelectElement, nextValue: string) {
  const nativeValueSetter = Object.getOwnPropertyDescriptor(
    globalThis.window.HTMLSelectElement.prototype,
    "value"
  )?.set;
  if (nativeValueSetter) {
    nativeValueSetter.call(sel, nextValue);
  } else {
    sel.value = nextValue;
  }
  sel.dispatchEvent(new Event("change", { bubbles: true }));
}

export function getNextEnabledOptionIndex(
  options: SelectPickerState["options"],
  currentIndex: number,
  delta: 1 | -1
) {
  for (let offset = 1; offset <= options.length; offset += 1) {
    const index = (currentIndex + delta * offset + options.length) % options.length;
    if (!options[index].disabled) return index;
  }
  return -1;
}

export function getSelectLabel(sel: HTMLSelectElement): string {
  if (sel.id) {
    const labelEl = document.querySelector<HTMLLabelElement>(
      `label[for="${CSS.escape(sel.id)}"]`
    );
    if (labelEl?.textContent?.trim()) return labelEl.textContent.trim();
  }
  return sel.getAttribute("aria-label") || "Selecionar opção";
}
