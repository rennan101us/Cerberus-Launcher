import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, CheckboxField, SelectField, ProgressBar } from "@renderer/components";
import type { ControllersState, CrossOverStatus, CrossOverGraphicsBackend, CrossOverSyncMode, CrossOverProvisionProgress } from "@types";
import { Gamepad2, MinusCircle, PlusCircle } from "lucide-react";
import { SyncIcon, CheckCircleIcon, DownloadIcon } from "@primer/octicons-react";
import "../macos-crossover-section.scss";
import { normalizeBottleName } from "./macos-crossover-section-part-1";
import type { MacOsCrossOverSectionProps } from "./macos-crossover-section-part-1";

export function MacOsCrossOverSection({
  game,
  onUpdateGame,
}: Readonly<MacOsCrossOverSectionProps>) {
  const { t } = useTranslation("game_options_crossover");
  const [status, setStatus] = useState<CrossOverStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  // Settings
  const initialCompat = game.macOSCompatibility;
  const [bottleName, setBottleName] = useState(() =>
    normalizeBottleName(initialCompat?.bottleName)
  );
  const [graphicsBackend, setGraphicsBackend] =
    useState<CrossOverGraphicsBackend>(
      initialCompat?.graphicsBackend ?? "d3dmetal"
    );
  const [syncMode, setSyncMode] = useState<CrossOverSyncMode>(
    initialCompat?.syncMode ?? "msync"
  );
  const [highRes, setHighRes] = useState(
    initialCompat?.highResolutionMode ?? false
  );
  const [metalHud, setMetalHud] = useState(initialCompat?.metalHud ?? false);
  const [rosettaAvx, setRosettaAvx] = useState(
    initialCompat?.rosettaAvx ?? true
  );

  const envString = Object.entries(initialCompat?.environmentVariables ?? {})
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const [envVars, setEnvVars] = useState(envString);
  const [dlssToMetalFx, setDlssToMetalFx] = useState(
    game.macOSCompatibility?.dlssToMetalFx ?? true
  );
  const [frameGeneration, setFrameGeneration] = useState<"off" | "2x" | "3x">(
    game.macOSCompatibility?.frameGeneration ?? "off"
  );
  const [forceVsync, setForceVsync] = useState(
    game.macOSCompatibility?.forceVsync ?? false
  );
  const [gameMode, setGameMode] = useState(
    game.macOSCompatibility?.gameMode ?? true
  );
  const [translationLayer, setTranslationLayer] = useState<"rosetta" | "fex">(
    game.macOSCompatibility?.translationLayer ?? "rosetta"
  );
  const [preferredLanguage, setPreferredLanguage] = useState<string>(
    game.macOSCompatibility?.preferredLanguage ?? ""
  );
  const [controllerTransportMode, setControllerTransportMode] = useState<
    "auto" | "hidapi_direct" | "mfi_native"
  >(game.macOSCompatibility?.controllerTransportMode ?? "auto");
  const [mouseInputMode, setMouseInputMode] = useState<"default" | "raw_hid">(
    game.macOSCompatibility?.mouseInputMode ?? "default"
  );
  const [dxmtLowLatencyPacing, setDxmtLowLatencyPacing] = useState<boolean>(
    game.macOSCompatibility?.dxmtLowLatencyPacing ?? false
  );
  const [headphoneSurround, setHeadphoneSurround] = useState<boolean>(
    game.macOSCompatibility?.headphoneSurround ?? false
  );
  const [benchmarkRecording, setBenchmarkRecording] = useState<boolean>(
    game.macOSCompatibility?.benchmarkRecording ?? false
  );
  const [pendingSteamUpdate, setPendingSteamUpdate] = useState<{
    progressPercent: number;
    downloading: boolean;
  } | null>(null);
  const [triggeringUpdate, setTriggeringUpdate] = useState(false);
  const latestEnvVarsRef = useRef(envString);
  latestEnvVarsRef.current = envVars;
  const envModifiedRef = useRef(false);
  const envDebounceRef = useRef<number | null>(null);

  // Sync state whenever game compatibility or game identity changes
  useEffect(() => {
    const compat = game.macOSCompatibility;
    if (compat) {
      if (compat.bottleName) {
        setBottleName(normalizeBottleName(compat.bottleName));
      }
      if (compat.graphicsBackend) setGraphicsBackend(compat.graphicsBackend);
      if (compat.syncMode) setSyncMode(compat.syncMode);
      setHighRes(compat.highResolutionMode ?? false);
      setMetalHud(compat.metalHud ?? false);
      setRosettaAvx(compat.rosettaAvx ?? true);
      setDlssToMetalFx(compat.dlssToMetalFx ?? true);
      setFrameGeneration(compat.frameGeneration ?? "off");
      setForceVsync(compat.forceVsync ?? false);
      setGameMode(compat.gameMode ?? true);
      setTranslationLayer(compat.translationLayer ?? "rosetta");
      setPreferredLanguage(compat.preferredLanguage ?? "");
      setControllerTransportMode(compat.controllerTransportMode ?? "auto");
      setMouseInputMode(compat.mouseInputMode ?? "default");
      setDxmtLowLatencyPacing(compat.dxmtLowLatencyPacing ?? false);
      setHeadphoneSurround(compat.headphoneSurround ?? false);
      setBenchmarkRecording(compat.benchmarkRecording ?? false);
      const str = Object.entries(compat.environmentVariables ?? {})
        .map(([k, v]) => `${k}=${v}`)
        .join("\n");
      setEnvVars(str);
      latestEnvVarsRef.current = str;
      envModifiedRef.current = false;
    }
  }, [game.macOSCompatibility, game.id]);

  // Blood Wine operations state
  const [provisionProgress, setProvisionProgress] =
    useState<CrossOverProvisionProgress | null>(null);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [trialMessage, setTrialMessage] = useState<string | null>(null);

  // Per-game controller profile override (Windows via Blood Wine)
  const [controllersState, setControllersState] =
    useState<ControllersState | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    game.controllerProfileId ?? ""
  );
  const [coopSlots, setCoopSlots] = useState<string[]>(() => {
    const initial = game.playerProfileIds ?? {};
    const keys = Object.keys(initial)
      .map(Number)
      .filter((n) => n >= 2 && n <= 8)
      .sort((a, b) => a - b);
    return keys.map((k) => initial[k] ?? "");
  });
  const [savingControllers, setSavingControllers] = useState(false);

  useEffect(() => {
    setSelectedProfileId(game.controllerProfileId ?? "");
    const initial = game.playerProfileIds ?? {};
    const keys = Object.keys(initial)
      .map(Number)
      .filter((n) => n >= 2 && n <= 8)
      .sort((a, b) => a - b);
    setCoopSlots(keys.map((k) => initial[k] ?? ""));
  }, [game.controllerProfileId, game.playerProfileIds]);

  useEffect(() => {
    void globalThis.window.electron
      .controllersGetState()
      .then(setControllersState)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (game.shop !== "steam") return;
    void globalThis.window.electron
      .getSteamPendingUpdates?.()
      .then((updates) => {
        const match = updates?.find((u) => u.appId === game.objectId);
        if (match) {
          setPendingSteamUpdate({
            progressPercent: match.progressPercent,
            downloading: match.downloading,
          });
        } else {
          setPendingSteamUpdate(null);
        }
      })
      .catch(() => {});
  }, [game.shop, game.objectId]);

  const persistControllerProfiles = async (
    p1ProfileId: string,
    nextCoop: string[]
  ) => {
    setSavingControllers(true);
    try {
      const playerMap: Record<number, string> = {};
      if (p1ProfileId) playerMap[1] = p1ProfileId;
      nextCoop.forEach((pid, idx) => {
        if (pid) playerMap[idx + 2] = pid;
      });
      await globalThis.window.electron.controllersSetGameProfiles(
        game.shop,
        game.objectId,
        p1ProfileId || null,
        Object.keys(playerMap).length > 0 ? playerMap : null
      );
      onUpdateGame?.();
      globalThis.window.dispatchEvent(new Event("library-update"));
    } catch {
      // ignore
    } finally {
      setSavingControllers(false);
    }
  };

  const fetchStatus = useCallback(
    async (forceRefresh = false) => {
      try {
        setLoadingStatus(true);
        const res =
          await globalThis.window.electron.getCrossOverStatus(forceRefresh);
        setStatus(res);
        if (!initialCompat?.bottleName && res.defaultBottle) {
          setBottleName(res.defaultBottle);
        }
      } catch {
        // ignore
      } finally {
        setLoadingStatus(false);
      }
    },
    [initialCompat?.bottleName]
  );

  useEffect(() => {
    fetchStatus();

    const unsubscribe = globalThis.window.electron.onCrossOverProvisionProgress(
      (progress) => {
        setProvisionProgress(progress);
        if (progress.phase === "done" || progress.phase === "error") {
          setIsProvisioning(false);
          fetchStatus(true);
        }
      }
    );

    return () => {
      unsubscribe();
    };
  }, [fetchStatus]);

  const handleSaveSettings = useCallback(
    async (overrides?: {
      bottle?: string;
      backend?: CrossOverGraphicsBackend;
      sync?: CrossOverSyncMode;
      highResolution?: boolean;
      hud?: boolean;
      avx?: boolean;
      dlss?: boolean;
      fg?: "off" | "2x" | "3x";
      vsync?: boolean;
      macGameMode?: boolean;
      translation?: "rosetta" | "fex";
      language?: string;
      controllerTransport?: "auto" | "hidapi_direct" | "mfi_native";
      mouseMode?: "default" | "raw_hid";
      dxmtPacing?: boolean;
      surround3d?: boolean;
      benchmark?: boolean;
      env?: string;
    }) => {
      const targetBottle = overrides?.bottle ?? bottleName;
      const targetBackend = overrides?.backend ?? graphicsBackend;
      const targetSync = overrides?.sync ?? syncMode;
      const targetHighRes = overrides?.highResolution ?? highRes;
      const targetHud = overrides?.hud ?? metalHud;
      const targetAvx = overrides?.avx ?? rosettaAvx;
      const targetDlss = overrides?.dlss ?? dlssToMetalFx;
      const targetFg = overrides?.fg ?? frameGeneration;
      const targetVsync = overrides?.vsync ?? forceVsync;
      const targetGameMode = overrides?.macGameMode ?? gameMode;
      const targetTranslation = overrides?.translation ?? translationLayer;
      const targetLanguage = overrides?.language ?? preferredLanguage;
      const targetControllerTransport =
        overrides?.controllerTransport ?? controllerTransportMode;
      const targetMouseMode = overrides?.mouseMode ?? mouseInputMode;
      const targetDxmtPacing = overrides?.dxmtPacing ?? dxmtLowLatencyPacing;
      const targetSurround3d = overrides?.surround3d ?? headphoneSurround;
      const targetBenchmark = overrides?.benchmark ?? benchmarkRecording;
      const targetEnv = overrides?.env ?? latestEnvVarsRef.current;

      const parsedEnv: Record<string, string> = {};
      for (const line of targetEnv.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const idx = trimmed.indexOf("=");
        if (idx > 0) {
          const key = trimmed.slice(0, idx).trim();
          const val = trimmed.slice(idx + 1).trim();
          if (key) parsedEnv[key] = val;
        }
      }

      try {
        await globalThis.window.electron.updateCrossOverSettings(
          game.shop,
          game.objectId,
          {
            bottleName: targetBottle,
            graphicsBackend: targetBackend,
            syncMode: targetSync,
            highResolutionMode: targetHighRes,
            metalHud: targetHud,
            rosettaAvx: targetAvx,
            dlssToMetalFx: targetDlss,
            frameGeneration: targetFg,
            forceVsync: targetVsync,
            gameMode: targetGameMode,
            translationLayer: targetTranslation,
            preferredLanguage: targetLanguage || undefined,
            controllerTransportMode: targetControllerTransport,
            mouseInputMode: targetMouseMode,
            dxmtLowLatencyPacing: targetDxmtPacing,
            headphoneSurround: targetSurround3d,
            benchmarkRecording: targetBenchmark,
            autoPresetApplied: true,
            environmentVariables: parsedEnv,
          }
        );
        onUpdateGame?.();
        globalThis.window.dispatchEvent(new Event("library-update"));
      } catch {
        // ignore
      }
    },
    [
      bottleName,
      game.objectId,
      game.shop,
      graphicsBackend,
      highRes,
      metalHud,
      onUpdateGame,
      rosettaAvx,
      syncMode,
      dlssToMetalFx,
      frameGeneration,
      forceVsync,
      gameMode,
      translationLayer,
      preferredLanguage,
      controllerTransportMode,
      mouseInputMode,
      dxmtLowLatencyPacing,
      headphoneSurround,
      benchmarkRecording,
    ]
  );

  const handleEnvChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setEnvVars(val);
    latestEnvVarsRef.current = val;
    envModifiedRef.current = true;

    if (envDebounceRef.current !== null) {
      window.clearTimeout(envDebounceRef.current);
    }
    envDebounceRef.current = window.setTimeout(() => {
      envModifiedRef.current = false;
      void handleSaveSettings({ env: val });
    }, 400);
  };

  const handleEnvBlur = () => {
    if (envDebounceRef.current !== null) {
      window.clearTimeout(envDebounceRef.current);
      envDebounceRef.current = null;
    }
    if (envModifiedRef.current) {
      envModifiedRef.current = false;
      void handleSaveSettings({ env: latestEnvVarsRef.current });
    }
  };

  useEffect(() => {
    return () => {
      if (envDebounceRef.current !== null) {
        window.clearTimeout(envDebounceRef.current);
        envDebounceRef.current = null;
      }
      if (envModifiedRef.current) {
        envModifiedRef.current = false;
        void handleSaveSettings({ env: latestEnvVarsRef.current });
      }
    };
  }, [handleSaveSettings]);

  const handleInstallCrossOver = async () => {
    setIsProvisioning(true);
    setProvisionProgress({
      phase: "checking",
      progress: 0,
      message: "Starting Blood Wine installation...",
    });
    try {
      await globalThis.window.electron.installCrossOverDemo();
    } catch (err) {
      setProvisionProgress({
        phase: "error",
        progress: 0,
        error: err instanceof Error ? err.message : "Installation failed",
      });
      setIsProvisioning(false);
    }
  };

  const handleResetTrial = async () => {
    try {
      const res = await globalThis.window.electron.resetCrossOverTrial();
      setTrialMessage(res.message);
      setTimeout(() => setTrialMessage(null), 4000);
    } catch {
      setTrialMessage("Falha ao atualizar ambiente Blood Wine");
      setTimeout(() => setTrialMessage(null), 4000);
    }
  };

  const bottleOptions = [
    {
      key: "Cerberus Bottle",
      value: "Cerberus Bottle",
      label: "Cerberus Bottle (Default)",
    },
  ];

  return (
    <div className="macos-crossover-section">
      {/* 1. Blood Wine Status & Provisioning */}
      <div className="macos-crossover-section__card">
        <div className="macos-crossover-section__card-header">
          <div>
            <h4 className="macos-crossover-section__card-title">
              {t("card_title")}
            </h4>
            <p className="macos-crossover-section__card-desc">
              {t("card_desc")}
            </p>
          </div>
          <div className="macos-crossover-section__status-row">
            {loadingStatus ? (
              <span className="macos-crossover-section__status-badge">
                {t("checking")}
              </span>
            ) : status?.installed ? (
              <span className="macos-crossover-section__status-badge macos-crossover-section__status-badge--installed">
                Blood Wine {status.version ? `v${status.version}` : t("ready")}
              </span>
            ) : (
              <span className="macos-crossover-section__status-badge macos-crossover-section__status-badge--missing">
                {t("not_setup")}
              </span>
            )}

            {status?.updateAvailable && (
              <span className="macos-crossover-section__status-badge macos-crossover-section__status-badge--update">
                {t("update_available", { version: status.latestVersion })}
              </span>
            )}
          </div>
        </div>

        {/* Progress box if downloading/installing */}
        {isProvisioning && provisionProgress && (
          <div className="macos-crossover-section__progress-box">
            <span style={{ fontSize: "12px", color: "#ffffff" }}>
              {provisionProgress.message || "Working..."}
            </span>
            <ProgressBar
              now={provisionProgress.progress}
              max={100}
              label={t("progress_label")}
              completed={provisionProgress.progress === 100}
            />
          </div>
        )}

        <div className="macos-crossover-section__actions">
          {!status?.installed ? (
            <Button
              theme="outline"
              onClick={handleInstallCrossOver}
              disabled={isProvisioning}
            >
              <span style={{ marginRight: "6px", display: "inline-flex" }}>
                <DownloadIcon size={14} />
              </span>
              {t("download_setup")}
            </Button>
          ) : status.updateAvailable ? (
            <Button
              theme="outline"
              onClick={handleInstallCrossOver}
              disabled={isProvisioning}
            >
              <span style={{ marginRight: "6px", display: "inline-flex" }}>
                <SyncIcon size={14} />
              </span>
              {t("update_engine", { version: status.latestVersion })}
            </Button>
          ) : null}

          <Button
            theme="outline"
            onClick={handleResetTrial}
            disabled={!status?.installed}
          >
            <span style={{ marginRight: "6px", display: "inline-flex" }}>
              <CheckCircleIcon size={14} />
            </span>
            {t("renew_environment")}
          </Button>

          {trialMessage && (
            <span style={{ fontSize: "12px", color: "#10b981" }}>
              {trialMessage}
            </span>
          )}
        </div>
      </div>

      {/* 2. Bottle Selection */}
      <div className="macos-crossover-section__card">
        <h4 className="macos-crossover-section__card-title">
          {t("bottle_title")}
        </h4>
        <p className="macos-crossover-section__card-desc">
          {t("bottle_desc")}
        </p>

        <SelectField
          label="Selected Environment"
          value={bottleName}
          options={bottleOptions}
          disabled
          onChange={(e) => {
            setBottleName(e.target.value);
            handleSaveSettings({ bottle: e.target.value });
          }}
        />

        {status?.bottlesDir && (
          <span style={{ fontSize: "11px", color: "#777777" }}>
            Environment path: {status.bottlesDir}/{bottleName}
          </span>
        )}
      </div>

      {/* 3. Graphics Backend */}
      <div className="macos-crossover-section__card">
        <h4 className="macos-crossover-section__card-title">
          Graphics Backend
        </h4>
        <p className="macos-crossover-section__card-desc">
          Choose the DirectX translation layer for Apple Silicon Metal
        </p>

        <div className="macos-crossover-section__grid">
          <button
            type="button"
            className={`macos-crossover-section__option-card ${
              graphicsBackend === "d3dmetal"
                ? "macos-crossover-section__option-card--selected"
                : ""
            }`}
            onClick={() => {
              setGraphicsBackend("d3dmetal");
              handleSaveSettings({ backend: "d3dmetal" });
            }}
          >
            <div className="macos-crossover-section__option-title">
              D3DMetal (Apple GPTK)
            </div>
            <div className="macos-crossover-section__option-desc">
              DirectX 11 / 12 to Metal translation by Apple. Best performance
              and compatibility for modern AAA titles.
            </div>
          </button>

          <button
            type="button"
            className={`macos-crossover-section__option-card ${
              graphicsBackend === "dxmt"
                ? "macos-crossover-section__option-card--selected"
                : ""
            }`}
            onClick={() => {
              setGraphicsBackend("dxmt");
              handleSaveSettings({ backend: "dxmt" });
            }}
          >
            <div className="macos-crossover-section__option-title">DXMT</div>
            <div className="macos-crossover-section__option-desc">
              DirectX 11 to Metal translation. High performance alternative with
              NVEXT support.
            </div>
          </button>

          <button
            type="button"
            className={`macos-crossover-section__option-card ${
              graphicsBackend === "dxvk"
                ? "macos-crossover-section__option-card--selected"
                : ""
            }`}
            onClick={() => {
              setGraphicsBackend("dxvk");
              handleSaveSettings({ backend: "dxvk" });
            }}
          >
            <div className="macos-crossover-section__option-title">DXVK</div>
            <div className="macos-crossover-section__option-desc">
              Vulkan-based translation via MoltenVK. Ideal for DirectX 9, 10,
              and older DirectX 11 games.
            </div>
          </button>

          <button
            type="button"
            className={`macos-crossover-section__option-card ${
              graphicsBackend === "wined3d"
                ? "macos-crossover-section__option-card--selected"
                : ""
            }`}
            onClick={() => {
              setGraphicsBackend("wined3d");
              handleSaveSettings({ backend: "wined3d" });
            }}
          >
            <div className="macos-crossover-section__option-title">WineD3D</div>
            <div className="macos-crossover-section__option-desc">
              Standard built-in Wine OpenGL/Metal layer. Highest compatibility
              for legacy titles.
            </div>
          </button>
        </div>
      </div>

      {/* 4. Synchronization Engine */}
      <div className="macos-crossover-section__card">
        <h4 className="macos-crossover-section__card-title">
          Synchronization Mode
        </h4>
        <p className="macos-crossover-section__card-desc">
          Controls thread synchronization between Windows APIs and macOS Darwin
          kernel
        </p>

        <div className="macos-crossover-section__grid">
          <button
            type="button"
            className={`macos-crossover-section__option-card ${
              syncMode === "msync"
                ? "macos-crossover-section__option-card--selected"
                : ""
            }`}
            onClick={() => {
              setSyncMode("msync");
              handleSaveSettings({ sync: "msync" });
            }}
          >
            <div className="macos-crossover-section__option-title">
              MSync (Mach Ports) - Recommended
            </div>
            <div className="macos-crossover-section__option-desc">
              Native Apple Mach semaphore synchronization. Provides highest FPS
              and eliminates CPU thread bottlenecks.
            </div>
          </button>

          <button
            type="button"
            className={`macos-crossover-section__option-card ${
              syncMode === "esync"
                ? "macos-crossover-section__option-card--selected"
                : ""
            }`}
            onClick={() => {
              setSyncMode("esync");
              handleSaveSettings({ sync: "esync" });
            }}
          >
            <div className="macos-crossover-section__option-title">
              ESync (Eventfd)
            </div>
            <div className="macos-crossover-section__option-desc">
              Eventfd-based synchronization. Compatible with games that exhibit
              race conditions under MSync.
            </div>
          </button>
        </div>
      </div>

      {/* 5. Display & Performance Flags */}
      <div className="macos-crossover-section__card">
        <h4 className="macos-crossover-section__card-title">
          Performance & Display Flags
        </h4>
        <div className="macos-crossover-section__flags">
          <CheckboxField
            label="High-Resolution Mode (Retina)"
            checked={highRes}
            onChange={(e) => {
              setHighRes(e.target.checked);
              handleSaveSettings({ highResolution: e.target.checked });
            }}
          />
          <CheckboxField
            label="Metal Performance HUD (Real-time FPS, Frame Time, and GPU Load)"
            checked={metalHud}
            onChange={(e) => {
              setMetalHud(e.target.checked);
              handleSaveSettings({ hud: e.target.checked });
            }}
          />
          <CheckboxField
            label="Rosetta AVX Emulation (Required for modern titles with AVX instruction sets)"
            checked={rosettaAvx}
            onChange={(e) => {
              setRosettaAvx(e.target.checked);
              handleSaveSettings({ avx: e.target.checked });
            }}
          />
          <CheckboxField
            label="DLSS → MetalFX (NVAPI/NGX — traduz DLSS para Apple MetalFX no D3DMetal)"
            checked={dlssToMetalFx}
            onChange={(e) => {
              setDlssToMetalFx(e.target.checked);
              handleSaveSettings({ dlss: e.target.checked });
            }}
          />
          <CheckboxField
            label="Force V-Sync (CAMetalLayer Display Sync)"
            checked={forceVsync}
            onChange={(e) => {
              setForceVsync(e.target.checked);
              handleSaveSettings({ vsync: e.target.checked });
            }}
          />
          <CheckboxField
            label="macOS Game Mode (Prioridade de CPU/GPU para o jogo)"
            checked={gameMode}
            onChange={(e) => {
              setGameMode(e.target.checked);
              handleSaveSettings({ macGameMode: e.target.checked });
            }}
          />
          <SelectField
            label="Modo de Controle (8BitDo 1000 Hz / XInput vs MFi)"
            value={controllerTransportMode}
            options={[
              {
                key: "auto",
                value: "auto",
                label: "Auto (HID Direto p/ 8BitDo USB/2.4G, MFi p/ Xbox BT)",
              },
              {
                key: "hidapi_direct",
                value: "hidapi_direct",
                label: "HID Direto 1000 Hz (Recomendado p/ 8BitDo XInput)",
              },
              {
                key: "mfi_native",
                value: "mfi_native",
                label: "MFi Nativo Apple (Xbox Series S/X & DualSense BT)",
              },
            ]}
            onChange={(e) => {
              const val = e.target.value as
                | "auto"
                | "hidapi_direct"
                | "mfi_native";
              setControllerTransportMode(val);
              handleSaveSettings({ controllerTransport: val });
            }}
          />
          <SelectField
            label="Modo de Mouse (Baixa Latência)"
            value={mouseInputMode}
            options={[
              { key: "default", value: "default", label: "Padrão (macOS)" },
              {
                key: "raw_hid",
                value: "raw_hid",
                label: "Raw HID Mouse (SteamDriver / Recall)",
              },
            ]}
            onChange={(e) => {
              const val = e.target.value as "default" | "raw_hid";
              setMouseInputMode(val);
              handleSaveSettings({ mouseMode: val });
            }}
          />
          <CheckboxField
            label="DXMT Low-Latency Present Pacing (maxFrameLatency=1, reduz latência em DX11)"
            checked={dxmtLowLatencyPacing}
            onChange={(e) => {
              setDxmtLowLatencyPacing(e.target.checked);
              handleSaveSettings({ dxmtPacing: e.target.checked });
            }}
          />
          <CheckboxField
            label="Headphone Surround 3D (7.1 → HRTF — requer runtime compatível)"
            checked={headphoneSurround}
            onChange={(e) => {
              setHeadphoneSurround(e.target.checked);
              handleSaveSettings({ surround3d: e.target.checked });
            }}
          />
          <CheckboxField
            label="Benchmark Metal HUD (Gravar FPS/1% Low com ⌃⌥B sem HUD visível)"
            checked={benchmarkRecording}
            onChange={(e) => {
              setBenchmarkRecording(e.target.checked);
              handleSaveSettings({ benchmark: e.target.checked });
            }}
          />
          <SelectField
            label="Frame Generation (Experimental — CAMetalLayer)"
            value={frameGeneration}
            options={[
              { key: "off", value: "off", label: "Desligado (Off)" },
              { key: "2x", value: "2x", label: "2x (Experimental — Metal FG)" },
              { key: "3x", value: "3x", label: "3x (Experimental — Metal FG)" },
            ]}
            onChange={(e) => {
              const val = e.target.value as "off" | "2x" | "3x";
              setFrameGeneration(val);
              handleSaveSettings({ fg: val });
            }}
          />
          <SelectField
            label="Camada de Tradução x86_64"
            value={translationLayer}
            options={[
              { key: "rosetta", value: "rosetta", label: "Rosetta 2 (Padrão)" },
              { key: "fex", value: "fex", label: "FEX (CrossOver Preview)" },
            ]}
            onChange={(e) => {
              const val = e.target.value as "rosetta" | "fex";
              setTranslationLayer(val);
              handleSaveSettings({ translation: val });
            }}
          />
          <SelectField
            label="Idioma Preferido do Jogo"
            value={preferredLanguage}
            options={[
              { key: "default", value: "", label: "Padrão" },
              { key: "pt-BR", value: "Portuguese - Brazil", label: "Portuguese - Brazil" },
              { key: "en", value: "English", label: "English" },
              { key: "es", value: "Spanish - Spain", label: "Spanish - Spain" },
              { key: "es-419", value: "Spanish - Latin America", label: "Spanish - Latin America" },
              { key: "ja", value: "Japanese", label: "Japanese" },
              { key: "fr", value: "French", label: "French" },
              { key: "de", value: "German", label: "German" },
              { key: "it", value: "Italian", label: "Italian" },
              { key: "ko", value: "Korean", label: "Korean" },
              { key: "zh-CN", value: "Simplified Chinese", label: "Simplified Chinese" },
              { key: "ru", value: "Russian", label: "Russian" },
            ]}
            onChange={(e) => {
              const val = e.target.value;
              setPreferredLanguage(val);
              handleSaveSettings({ language: val });
            }}
          />
        </div>
        {pendingSteamUpdate && (
          <div style={{ marginTop: "12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <span>
              {pendingSteamUpdate.downloading
                ? `Atualizando via Steam Headless (${pendingSteamUpdate.progressPercent}%)...`
                : "Atualização Steam disponível para este jogo."}
            </span>
            <Button
              theme="primary"
              disabled={triggeringUpdate || pendingSteamUpdate.downloading}
              onClick={async () => {
                setTriggeringUpdate(true);
                await globalThis.window.electron
                  .triggerSteamGameUpdate?.(game.objectId)
                  .catch(() => {});
                setTriggeringUpdate(false);
              }}
            >
              {pendingSteamUpdate.downloading ? "Baixando..." : "Atualizar Agora"}
            </Button>
          </div>
        )}
      </div>

      {/* 6. Controller & Co-op Profile (Blood Wine SDL_GAMECONTROLLERCONFIG) */}
      {controllersState && (
        <div className="macos-crossover-section__card">
          <div className="macos-crossover-section__card-header">
            <div>
              <h4 className="macos-crossover-section__card-title">
                <Gamepad2
                  size={15}
                  style={{ verticalAlign: "middle", marginRight: "6px" }}
                />
                Perfil de Controle e Co-op (Blood Wine)
              </h4>
              <p className="macos-crossover-section__card-desc">
                Aplica o remapeamento via SDL_GAMECONTROLLERCONFIG ao iniciar
                este jogo no Windows/Blood Wine.
              </p>
            </div>
            {coopSlots.length < 7 && (
              <Button
                theme="outline"
                disabled={savingControllers}
                onClick={() => {
                  const defaultPid =
                    controllersState.activeProfileId ||
                    controllersState.profiles[0]?.id ||
                    "";
                  const next = [...coopSlots, defaultPid];
                  setCoopSlots(next);
                  void persistControllerProfiles(selectedProfileId, next);
                }}
              >
                <PlusCircle size={14} style={{ marginRight: "6px" }} />
                Adicionar Jogador (P{coopSlots.length + 2})
              </Button>
            )}
          </div>

          <SelectField
            label="Jogador 1 (P1)"
            value={selectedProfileId}
            disabled={savingControllers}
            options={[
              {
                key: "",
                value: "",
                label: "Usar perfil global ativo da aba Controles",
              },
              ...controllersState.profiles.map((p) => ({
                key: p.id,
                value: p.id,
                label: p.targetDeviceName
                  ? `${p.name} (${p.targetDeviceName})`
                  : p.name,
              })),
            ]}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedProfileId(val);
              void persistControllerProfiles(val, coopSlots);
            }}
          />

          {coopSlots.map((slotProfileId, idx) => (
            <div
              key={idx}
              style={{
                display: "flex",
                gap: "8px",
                alignItems: "flex-end",
                marginTop: "8px",
              }}
            >
              <div style={{ flex: 1 }}>
                <SelectField
                  label={`Jogador ${idx + 2} (P${idx + 2})`}
                  value={slotProfileId}
                  disabled={savingControllers}
                  options={controllersState.profiles.map((p) => ({
                    key: p.id,
                    value: p.id,
                    label: p.targetDeviceName
                      ? `${p.name} (${p.targetDeviceName})`
                      : p.name,
                  }))}
                  onChange={(e) => {
                    const next = [...coopSlots];
                    next[idx] = e.target.value;
                    setCoopSlots(next);
                    void persistControllerProfiles(selectedProfileId, next);
                  }}
                />
              </div>
              <Button
                theme="outline"
                disabled={savingControllers}
                onClick={() => {
                  const next = coopSlots.filter((_, i) => i !== idx);
                  setCoopSlots(next);
                  void persistControllerProfiles(selectedProfileId, next);
                }}
              >
                <MinusCircle size={14} />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* 7. Custom Environment Variables */}
      <div className="macos-crossover-section__card">
        <h4 className="macos-crossover-section__card-title">
          Environment Variables
        </h4>
        <p className="macos-crossover-section__card-desc">
          Add custom environment variables in KEY=VALUE format (one per line)
        </p>
        <textarea
          className="macos-crossover-section__env-textarea"
          value={envVars}
          placeholder="MVK_CONFIG_LOG_LEVEL=1&#10;WINE_SIMULATE_WRITECOPY=1"
          onChange={handleEnvChange}
          onBlur={handleEnvBlur}
        />
      </div>
    </div>
  );
}
