import { createContext, useContext, type ButtonHTMLAttributes } from "react";
import { FocusItem } from "../../components/common/focus-item";
import type { FocusOverrides } from "../../services";
import type { FocusItemActions } from "../../types/focus-item-actions.types";
import {
  useMusicItemMenuProps,
  type MusicContextMenuTarget,
} from "./music-item-context-menu";

export const MusicFocusLockContext = createContext(false);

/** Keep music's native styles while registering every action for spatial focus. */
export function MusicButton({
  disabled,
  focusId,
  navigationOverrides,
  actions,
  menuTarget,
  onContextMenu,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  focusId?: string;
  navigationOverrides?: FocusOverrides;
  actions?: FocusItemActions;
  menuTarget?: MusicContextMenuTarget | null;
}) {
  const focusLocked = useContext(MusicFocusLockContext);
  const menuProps = useMusicItemMenuProps(menuTarget, focusId);
  const resolvedActions = actions ?? menuProps.actions;
  const handleContextMenu: ButtonHTMLAttributes<HTMLButtonElement>["onContextMenu"] =
    onContextMenu || menuProps.onContextMenu
      ? (e) => {
          onContextMenu?.(e);
          menuProps.onContextMenu?.(e);
        }
      : undefined;

  return (
    <FocusItem
      id={focusId}
      asChild
      actions={resolvedActions}
      navigationOverrides={navigationOverrides}
      navigationState={disabled || focusLocked ? "disabled" : "active"}
    >
      <button
        type="button"
        disabled={disabled}
        onContextMenu={handleContextMenu}
        {...props}
      />
    </FocusItem>
  );
}
