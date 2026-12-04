import type { FocusItemActions, NavigationActionContext } from "../../types";

export interface RegisteredFocusItemActions {
  itemId: string;
  actions: FocusItemActions;
  getElement: () => HTMLElement | null;
}

export type PrimaryResolution =
  | {
      kind: "explicit-action";
      item: RegisteredFocusItemActions;
      context: NavigationActionContext;
      action: Exclude<FocusItemActions["primary"], "auto" | "off" | null>;
    }
  | {
      kind: "auto-click";
      item: RegisteredFocusItemActions;
      context: NavigationActionContext;
      target: HTMLElement;
    }
  | {
      kind: "unresolved";
      item: RegisteredFocusItemActions;
      reason:
        | "primary-off"
        | "missing-item"
        | "inactive-item"
        | "no-clickable-target";
    };

export const PRIMARY_CLICKABLE_MARKER_SELECTOR = "[data-navigation-primary]";

export const CLICKABLE_TARGET_SELECTOR = [
  "button",
  "a[href]",
  '[role="button"]',
  '[role="link"]',
  "[data-navigation-click]",
].join(", ");

export function isDisabledClickableTarget(target: Element) {
  return target instanceof HTMLButtonElement
    ? target.disabled
    : target.getAttribute("aria-disabled") === "true";
}
