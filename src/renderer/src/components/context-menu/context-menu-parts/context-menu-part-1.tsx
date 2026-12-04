import React from "react";

export interface ContextMenuItemData {
  id: string;
  label: string;
  icon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  onClick?: () => void;
  onContextMenu?: (event: React.MouseEvent<HTMLElement>) => void;
  closeOnClick?: boolean;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  submenu?: ContextMenuItemData[];
}

export interface ContextMenuProps {
  items: ContextMenuItemData[];
  visible: boolean;
  position: { x: number; y: number };
  onClose: () => void;
  children?: React.ReactNode;
  className?: string;
  forceOpenSubmenuId?: string;
}
