import type { NxTargetPlatform, NxDependencyCategory } from "./nxnative-1.types";

export interface NxBuildJobEvent {
  jobId: string;
  objectId: string;
  shop: "switch1" | "switch2";
  gameTitle: string;
  platform: NxTargetPlatform;
  phase:
    | "start"
    | "stage"
    | "step"
    | "progress"
    | "done"
    | "error"
    | "cancelled";
  stageName?: string;
  stageIndex?: number;
  stageTotal?: number;
  step?: string;
  fraction?: number;
  doneBytes?: number;
  totalBytes?: number;
  etaSeconds?: number;
  outputPath?: string;
  error?: string;
}

export interface NxDependencyStatus {
  id: string;
  name: string;
  isAvailable: boolean;
  details: string;
  recommendation?: string;
  isProtected: boolean;
  downloadSizeBadge?: string;
  installedSizeBadge?: string;
  category: NxDependencyCategory;
}

export interface NxInstallerProgressEvent {
  action: "install" | "repair" | "uninstall" | "installAll" | "repairAll";
  dependencyId?: string;
  itemName?: string;
  phase: "start" | "output" | "item_done" | "complete";
  line?: string;
  success?: boolean;
}

export interface NxRepoInfo {
  path: string;
  isValid: boolean;
  localCommit: string;
  remoteCommit: string;
  upstreamBehindCount: number;
  isGitRepo: boolean;
  error?: string;
}

export interface NxReposStatus {
  nxnative: NxRepoInfo;
  nx2android: NxRepoInfo;
}

export interface NxProdKeysInfo {
  path: string | null;
  sourceName: string | null;
  isValid: boolean;
  firmwareSummary?: string;
  error?: string;
}

export interface NxStorageStats {
  buildCacheBytes: number;
  artworkCacheBytes: number;
  iCloudBytes: number;
  iCloudAvailable: boolean;
  iCloudSyncEnabled: boolean;
  outputFreeBytes: number;
  stagingFreeBytes: number;
}

export interface NxSystemHardwareInfo {
  chipName: string;
  coreCount: number;
  physicalRamGB: number;
  supports120Hz: boolean;
}

export type SwitchButton =
  | "A"
  | "B"
  | "X"
  | "Y"
  | "L"
  | "R"
  | "ZL"
  | "ZR"
  | "Plus"
  | "Minus"
  | "L3"
  | "R3"
  | "Up"
  | "Down"
  | "Left"
  | "Right"
  | "Home"
  | "Capture";

export type MouseInputMode =
  | "auto"
  | "rightStick"
  | "nativeSwitch2"
  | "touchscreen";

export interface ControllerExtraButton {
  id: string;
  label: string;
  physicalElement: string;
  actionType: "copy" | "macro";
  targetButton?: SwitchButton;
  macroButtons?: [SwitchButton, SwitchButton];
}

export type ControllerModelId =
  | "auto"
  | "xbox"
  | "dualsense"
  | "dualshock4"
  | "switch_pro"
  | "eightbitdo"
  | "steam_new";

export type LogicalGamepadBindings = Partial<Record<SwitchButton, string[]>>;

export interface ControllerProfile {
  id: string;
  name: string;
  isDefault: boolean;
  targetDeviceName: string;
  /** Modelo visual preferido para o remapper (ou "auto" baseado no controle conectado) */
  controllerModel?: ControllerModelId;
  /** Mapeamento profissional livre: cada alvo lógico aceita 0..N botões físicos, e 1 físico pode estar em N alvos */
  logicalBindings?: LogicalGamepadBindings;
  gamepadBindings: Record<string, SwitchButton>;
  keyboardBindings: Record<string, SwitchButton>; // macOS virtual keycode string -> SwitchButton
  mouseBindings?: Record<string, SwitchButton>;
  extraButtons?: ControllerExtraButton[];
  keyboardMovement: {
    up: number;
    left: number;
    down: number;
    right: number;
  };
  analogDeadzone: number;
  mouseMode: MouseInputMode;
  mouseAsRightStick: boolean;
  mouseSensitivity: number;
  mouseInvertX: boolean;
  mouseInvertY: boolean;
  mouseRightStickMode: "cursorLock" | "rightDrag";
  mouseSwitch2Enabled: boolean;
  mouseSwitch2PointerSpeed: number;
  mouseSwitch2LockCursor: boolean;
  mouseSwitch2PrimaryButton: "left" | "right";
  mouseSwitch2Side: "right" | "left";
  mouseSwitch2InvertY: boolean;
  enableRumble: boolean;
  rumbleStrength: number;
  rumbleFloorBoost: boolean;
  /** macOS SDL driver injection backend for CrossOver / Red Wine games */
  sdlDriverBackend?: "auto" | "mfi" | "hidapi";
}

export interface BluetoothDeviceInfo {
  name: string;
  isBle: boolean;
  minorType?: string;
  vendorId?: string;
  productId?: string;
  firmwareVersion?: string;
}

export interface BluetoothDiagnosticsResult {
  hasAirPodsOrAudioConnected: boolean;
  connectedAudioDevices: string[];
  gamepadDevices: BluetoothDeviceInfo[];
  isGameModeCapable: boolean;
}

export interface ControllersState {
  profiles: ControllerProfile[];
  activeProfileId: string;
  /** Player slot ("0".."7" for P1..P8) -> Profile ID */
  playerProfileIds: Record<string, string>;
}

export type AppLogLevel = "info" | "step" | "success" | "warning" | "error";

export type AppLogSource =
  | "nxnative"
  | "nx2android"
  | "build"
  | "installer"
  | "sources"
  | "crossover"
  | "controllers"
  | "system";

export interface AppLogEntry {
  id: string;
  timestamp: string;
  level: AppLogLevel;
  source: AppLogSource;
  message: string;
}
