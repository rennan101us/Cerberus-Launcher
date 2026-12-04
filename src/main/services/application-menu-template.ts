import type { MenuItemConstructorOptions } from "electron";

export interface MacApplicationMenuDeps {
  appName: string;
  onCheckForUpdates: () => void | Promise<void>;
  onOpenSettings: () => void;
}

export const buildMacApplicationMenuTemplate = ({
  appName,
  onCheckForUpdates,
  onOpenSettings,
}: MacApplicationMenuDeps): MenuItemConstructorOptions[] => [
  {
    label: appName,
    submenu: [
      { role: "about", label: `About ${appName}` },
      {
        label: "Check for Updates...",
        click: () => {
          void onCheckForUpdates();
        },
      },
      {
        label: "Preferences...",
        accelerator: "CmdOrCtrl+,",
        click: () => {
          onOpenSettings();
        },
      },
      { type: "separator" },
      { role: "services" },
      { type: "separator" },
      { role: "hide", label: `Hide ${appName}` },
      { role: "hideOthers" },
      { role: "unhide" },
      { type: "separator" },
      { role: "quit", label: `Quit ${appName}` },
    ],
  },
  {
    label: "Arquivo",
    submenu: [{ role: "close", label: "Fechar janela" }],
  },
  {
    label: "Editar",
    submenu: [
      { role: "undo" },
      { role: "redo" },
      { type: "separator" },
      { role: "cut" },
      { role: "copy" },
      { role: "paste" },
      { role: "pasteAndMatchStyle" },
      { role: "delete" },
      { role: "selectAll" },
    ],
  },
  {
    label: "Exibir",
    submenu: [
      { role: "reload" },
      { role: "forceReload" },
      { role: "toggleDevTools" },
      { type: "separator" },
      { role: "resetZoom" },
      { role: "zoomIn" },
      { role: "zoomOut" },
      { type: "separator" },
      { role: "togglefullscreen" },
    ],
  },
  {
    label: "Janela",
    submenu: [
      { role: "minimize" },
      { role: "zoom" },
      { type: "separator" },
      { role: "front" },
      { type: "separator" },
      { role: "close" },
    ],
  },
  {
    label: "Ajuda",
    role: "help",
    submenu: [{ role: "about", label: `Sobre ${appName}` }],
  },
];
