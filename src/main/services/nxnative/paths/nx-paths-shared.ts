export const NXNATIVE_OFFICIAL_REPO_URL =
  "https://gitlab.com/rennan-group2/nxnative_Launcher.git";

export const NXNATIVE_UPSTREAM_REPO_URL =
  "https://github.com/seedds/nxnative.git";

export const NXNATIVE_OOT_ENGINE_REPO_URL =
  "https://github.com/xBritik/Bowshot.git";

export const NX2ANDROID_REPO_URL = "https://github.com/shirai91/nx2android.git";

export interface PythonRuntimeInfo {
  path: string | null;
  version: string;
  isSufficient: boolean;
  hasAndroidModules: boolean;
  isStable: boolean;
  isExperimental: boolean;
}
