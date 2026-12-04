export interface PermissionPrompt {
  requestId: string;
  permission: string;
  origin: string;
}

export interface ContextMenuState {
  x: number;
  y: number;
  linkUrl?: string;
  selectionText?: string;
  isEditable?: boolean;
}

export interface WebInputState {
  tabId: string;
  value: string;
}
