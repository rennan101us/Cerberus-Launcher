import type { FocusItemHoldButton, FocusItemPressButton } from "../types";
import { NavigationItemActionsServiceLayer1 } from "./navigation-item-actions.service-parts/navigation-item-actions.service-layer-1";
export * from "./navigation-item-actions.service-parts/navigation-item-actions.service-shared";

export class NavigationItemActionsService extends NavigationItemActionsServiceLayer1 {
  private static instance: NavigationItemActionsService;

  public static getInstance(): NavigationItemActionsService {
    if (!this.instance) {
      this.instance = new NavigationItemActionsService();
    }
    return this.instance;
  }
  public triggerPressActionForFocusedItem(
    button: FocusItemPressButton,
    originalEvent: Event | null = null
  ) {
    const registeredItem = this.getFocusedRegisteredItem();

    if (!registeredItem) return false;

    const action = registeredItem.actions.press?.[button];

    if (!action) return false;

    action(this.createActionContext(registeredItem.itemId, originalEvent));

    return true;
  }

  public hasPressActionForFocusedItem(button: FocusItemPressButton) {
    const registeredItem = this.getFocusedRegisteredItem();

    if (!registeredItem) return false;

    return Boolean(registeredItem.actions.press?.[button]);
  }

  public triggerHoldActionForFocusedItem(
    button: FocusItemHoldButton,
    originalEvent: Event | null = null
  ) {
    const registeredItem = this.getFocusedRegisteredItem();

    if (!registeredItem) return false;

    const action = registeredItem.actions.hold?.[button];

    if (!action) return false;

    action(this.createActionContext(registeredItem.itemId, originalEvent));

    return true;
  }

  public hasHoldActionForFocusedItem(button: FocusItemHoldButton) {
    const registeredItem = this.getFocusedRegisteredItem();

    if (!registeredItem) return false;

    return Boolean(registeredItem.actions.hold?.[button]);
  }
}
