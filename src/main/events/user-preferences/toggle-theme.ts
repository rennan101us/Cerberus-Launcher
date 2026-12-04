import { nativeTheme } from "electron";
import { registerEvent } from "../register-event";
import { WindowManager } from "@main/services/window-manager";

const toggleTheme = async () => {
  nativeTheme.themeSource = "dark";
  WindowManager.syncDynamicAppIcon();
  return true;
};

const getThemeMode = async () => {
  return {
    shouldUseDarkColors: true,
    themeSource: "dark" as const,
  };
};

registerEvent("toggleTheme", toggleTheme);
registerEvent("getThemeMode", getThemeMode);
