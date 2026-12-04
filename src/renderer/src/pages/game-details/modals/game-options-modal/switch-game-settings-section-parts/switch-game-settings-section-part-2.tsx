import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Cloud,
  Download,
  FolderOpen,
  Gamepad2,
  Hammer,
  MinusCircle,
  PlusCircle,
  Trash2,
  Upload,
} from "lucide-react";
import cn from "classnames";
import type {
  ControllersState,
  NxGameModItem,
  NxGamePreset,
  NxGameRuntimeConfig,
} from "@types";
import {
  Badge,
  Button,
  CheckboxField,
  SelectField,
  TextField,
} from "@renderer/components";
import { useToast } from "@renderer/hooks";
import "../switch-game-settings-section.scss";
import { LANGUAGE_LABELS } from "./switch-game-settings-section-part-1";
import type { SwitchGameSettingsSectionProps } from "./switch-game-settings-section-part-1";

export function SwitchGameSettingsSection({
  game,
  onOpenPortModal,
  onUpdateGame,
}: Readonly<SwitchGameSettingsSectionProps>) {
  const { t } = useTranslation("game_options_switch");
  const { showSuccessToast, showErrorToast } = useToast();

  const shop: "switch1" | "switch2" =
    game.shop === "switch2" ? "switch2" : "switch1";
  const titleId = (game.switchTitleId || game.objectId).toUpperCase();
  const isOot =
    titleId === "0400486024DEC000" ||
    game.title.toLowerCase().includes("ocarina");

  const [config, setConfig] = useState<NxGameRuntimeConfig | null>(null);
  const [presets, setPresets] = useState<NxGamePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [newPresetName, setNewPresetName] = useState("");

  const [controllersState, setControllersState] =
    useState<ControllersState | null>(null);
  const [supportedLanguages, setSupportedLanguages] = useState<string[]>([
    "en-US",
    "pt-BR",
  ]);
  const [mods, setMods] = useState<NxGameModItem[]>([]);
  const [isDraggingMod, setIsDraggingMod] = useState(false);
  const [iCloudStatus, setICloudStatus] = useState({
    available: false,
    enabled: false,
  });

  const loadAll = useCallback(async () => {
    const cfgPromise = window.electron.nxGetGameRuntimeConfig(
      shop,
      game.objectId
    );
    const presetsPromise = window.electron.nxListPresets(titleId, game.title);
    const ctrlPromise = window.electron.controllersGetState();
    const langsPromise = window.electron.nxGetGameLanguages(
      game.switchPortedAppPath || game.executablePath || ""
    );
    const modsPromise = window.electron.nxListMods(
      titleId,
      game.switchPortedAppPath || game.executablePath || null
    );
    const icloudPromise = window.electron.nxGetGameICloudStatus(titleId);

    // Resolve runtime config immediately so the modal renders without waiting for auxiliary checks
    const cfg = await cfgPromise;
    setConfig(cfg);
    if (cfg?.selectedPresetId) {
      setSelectedPresetId(cfg.selectedPresetId);
    }

    const [presetList, ctrlState, langs, modList, icloud] = await Promise.all([
      presetsPromise,
      ctrlPromise,
      langsPromise,
      modsPromise,
      icloudPromise,
    ]);

    setPresets(presetList);
    setControllersState(ctrlState);
    setSupportedLanguages(langs.supported);
    setMods(modList);
    setICloudStatus(icloud);

    // If no preset is marked as selected yet, attempt matching by visual parameters
    if (cfg && !cfg.selectedPresetId) {
      const match = presetList.find(
        (p) =>
          p.config.enable60FPS === cfg.enable60FPS &&
          p.config.isDockedMode === cfg.isDockedMode &&
          p.config.enableMetalFXUpscale === cfg.enableMetalFXUpscale &&
          p.config.enableGameMode === cfg.enableGameMode
      );
      if (match) {
        setSelectedPresetId(match.id);
      }
    }
  }, [
    shop,
    game.objectId,
    game.title,
    game.switchPortedAppPath,
    game.executablePath,
    titleId,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const configuredSlots = useMemo(() => {
    const slots = new Set<number>([0]);
    if (config?.playerProfileIds) {
      for (const k of Object.keys(config.playerProfileIds)) {
        const idx = Number.parseInt(k, 10);
        if (idx >= 0 && idx < 8) slots.add(idx);
      }
    }
    return Array.from(slots).sort((a, b) => a - b);
  }, [config?.playerProfileIds]);

  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;
  const hasPendingSaveRef = useRef(false);
  const initialLoadRef = useRef(true);

  const saveRuntimeConfig = useCallback(
    async (cfgToSave: NxGameRuntimeConfig) => {
      hasPendingSaveRef.current = false;
      try {
        await window.electron.nxSaveGameRuntimeConfig(
          shop,
          game.objectId,
          cfgToSave
        );
        await onUpdateGame?.();
        globalThis.window.dispatchEvent(new Event("library-update"));
      } catch {
        // ignore
      }
    },
    [shop, game.objectId, onUpdateGame]
  );

  const patchConfig = (partial: Partial<NxGameRuntimeConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...partial };
      latestConfigRef.current = next;
      return next;
    });
  };

  useEffect(() => {
    if (initialLoadRef.current) {
      if (config) {
        initialLoadRef.current = false;
      }
      return;
    }
    if (!config) return;
    hasPendingSaveRef.current = true;
    const timeout = setTimeout(() => {
      void saveRuntimeConfig(config);
    }, 200);
    return () => {
      clearTimeout(timeout);
      if (hasPendingSaveRef.current && latestConfigRef.current) {
        hasPendingSaveRef.current = false;
        void window.electron
          .nxSaveGameRuntimeConfig(shop, game.objectId, latestConfigRef.current)
          .then(() => {
            void onUpdateGame?.();
            globalThis.window.dispatchEvent(new Event("library-update"));
          })
          .catch(() => {});
      }
    };
  }, [config, shop, game.objectId, saveRuntimeConfig, onUpdateGame]);

  const handleApplyPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = presets.find((p) => p.id === presetId);
    if (!found || !config) return;
    const nextConfig: NxGameRuntimeConfig = {
      ...config,
      ...found.config,
      selectedPresetId: presetId,
      gameLanguage: config.gameLanguage,
      controllerProfileId: config.controllerProfileId,
      playerProfileIds: config.playerProfileIds,
    };
    latestConfigRef.current = nextConfig;
    setConfig(nextConfig);
    void saveRuntimeConfig(nextConfig);
    showSuccessToast(`Preset "${found.name}" aplicado e salvo.`);
  };

  const handleSaveCustomPreset = async () => {
    if (!config || !newPresetName.trim()) return;
    await window.electron.nxSavePreset(
      titleId,
      newPresetName.trim(),
      config,
      game.title
    );
    setNewPresetName("");
    setPresets(await window.electron.nxListPresets(titleId, game.title));
    showSuccessToast("Preset salvo com sucesso!");
  };

  const handleImportPreset = async () => {
    const imported = await window.electron.nxImportPresetDialog(
      titleId,
      game.title
    );
    if (!imported) return;
    const refreshed = await window.electron.nxListPresets(titleId, game.title);
    setPresets(refreshed);
    setSelectedPresetId(imported.id);
    const nextConfig: NxGameRuntimeConfig = {
      ...config,
      ...imported.config,
      selectedPresetId: imported.id,
    };
    latestConfigRef.current = nextConfig;
    setConfig(nextConfig);
    void saveRuntimeConfig(nextConfig);
    showSuccessToast(`Preset "${imported.name}" importado.`);
  };

  const handleExportSelectedPreset = async () => {
    if (!config) return;
    const preset: NxGamePreset = presets.find(
      (p) => p.id === selectedPresetId
    ) || {
      id: "current",
      name: `${game.title}_Preset`,
      titleId,
      isBuiltIn: false,
      config,
      createdAt: new Date().toISOString(),
    };
    const out = await window.electron.nxExportPresetDialog(preset, game.title);
    if (out) showSuccessToast(`Preset exportado com sucesso!`);
  };

  const handleAddCoopSlot = () => {
    if (!config || !controllersState) return;
    const nextSlot = [0, 1, 2, 3, 4, 5, 6, 7].find(
      (i) => !configuredSlots.includes(i)
    );
    if (nextSlot === undefined) return;
    const defaultId =
      controllersState.playerProfileIds[String(nextSlot)] ||
      controllersState.activeProfileId;
    patchConfig({
      playerProfileIds: {
        ...(config.playerProfileIds || {}),
        [String(nextSlot)]: defaultId,
      },
    });
  };

  const handleRemoveCoopSlot = (slot: number) => {
    if (!config || slot === 0) return;
    const nextMap = { ...(config.playerProfileIds || {}) };
    delete nextMap[String(slot)];
    patchConfig({
      playerProfileIds: Object.keys(nextMap).length > 0 ? nextMap : null,
    });
  };

  const handleSetSlotProfile = (slot: number, profileId: string) => {
    if (!config) return;
    const nextMap = { ...(config.playerProfileIds || {}) };
    if (!profileId) {
      delete nextMap[String(slot)];
    } else {
      nextMap[String(slot)] = profileId;
    }
    patchConfig({
      playerProfileIds: Object.keys(nextMap).length > 0 ? nextMap : null,
      ...(slot === 0 ? { controllerProfileId: profileId || null } : {}),
    });
  };

  const handleToggleICloud = async () => {
    const next = !iCloudStatus.enabled;
    const coverPath = game.libraryHeroImageUrl || game.iconUrl || null;
    const res = await window.electron.nxSetGameICloudSync(
      titleId,
      next,
      coverPath
    );
    if (res.ok) {
      setICloudStatus((prev) => ({ ...prev, enabled: res.enabled }));
      showSuccessToast(
        res.enabled
          ? "Sincronização na nuvem ativada para este jogo."
          : "Saves revertidos para armazenamento local."
      );
    } else {
      showErrorToast(res.error || "Falha ao alterar sincronização na nuvem.");
    }
  };

  const handleModDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingMod) setIsDraggingMod(true);
  };

  const handleModDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingMod(false);
  };

  const handleModDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingMod(false);

    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;

    let installedAny = false;
    for (const file of files) {
      const filePath = (file as File & { path?: string }).path;
      if (!filePath) continue;
      try {
        const updated = await window.electron.nxInstallModFromPath(
          titleId,
          filePath
        );
        if (updated) {
          setMods(updated);
          installedAny = true;
        }
      } catch {
        showErrorToast(`Falha ao instalar mod: ${file.name}`);
      }
    }

    if (installedAny) {
      showSuccessToast("Mod instalado com sucesso!");
    }
  };

  if (!config) {
    return <p>{t("loading")}</p>;
  }

  return (
    <div className="switch-game-settings">
      <div className="switch-game-settings__top-bar">
        <div>
          <h3>
            {shop === "switch2" ? "Switch 2" : "Switch 1"} — Configurações
          </h3>
        </div>
        <div className="switch-game-settings__top-actions">
          <span
            style={{
              fontSize: 12,
              color: "var(--color-accent)",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                backgroundColor: "var(--color-accent)",
                display: "inline-block",
              }}
            />
            Salvo automaticamente
          </span>
          {onOpenPortModal && (
            <Button theme="outline" size="small" onClick={onOpenPortModal}>
              <Hammer size={13} /> Re-portar
            </Button>
          )}
        </div>
      </div>

      {/* 1. Predefinições */}
      <div className="switch-game-settings__card">
        <h4>{t("presets_title")}</h4>
        <div className="switch-game-settings__row">
          <SelectField
            theme="dark"
            value={selectedPresetId}
            onChange={(e) => handleApplyPreset(e.target.value)}
            options={[
              { key: "", value: "", label: t("select_preset") },
              ...presets.map((p) => ({
                key: p.id,
                value: p.id,
                label: p.name,
              })),
            ]}
          />
          <Button theme="outline" size="small" onClick={handleImportPreset}>
            <Upload size={13} /> {t("import")}
          </Button>
          <Button
            theme="outline"
            size="small"
            onClick={handleExportSelectedPreset}
          >
            <Download size={13} /> {t("export")}
          </Button>
        </div>
        <div className="switch-game-settings__row">
          <TextField
            theme="dark"
            placeholder={t("save_preset_placeholder")}
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            rightContent={
              <Button
                theme="outline"
                size="small"
                onClick={handleSaveCustomPreset}
                disabled={!newPresetName.trim()}
              >
                {t("save_preset")}
              </Button>
            }
          />
        </div>
      </div>

      {/* 2. Taxa de Quadros Alvo */}
      <div className="switch-game-settings__card">
        <h4>{t("framerate_title")}</h4>
        {isOot ? (
          <>
            <div
              className="switch-game-settings__segmented"
              role="radiogroup"
              aria-label="Taxa de Quadros (FPS)"
            >
              {([30, 40, 60] as const).map((fps) => {
                const activeFps =
                  config.fpsTarget ?? (config.enable60FPS ? 60 : 30);
                return (
                  <button
                    key={fps}
                    type="button"
                    role="radio"
                    aria-checked={activeFps === fps}
                    className={cn("switch-game-settings__segmented-btn", {
                      active: activeFps === fps,
                    })}
                    onClick={() =>
                      patchConfig({
                        fpsTarget: fps,
                        enable60FPS: fps === 60,
                      })
                    }
                  >
                    {fps === 40 ? "40 FPS (120Hz)" : `${fps} FPS`}
                  </button>
                );
              })}
            </div>
            <small className="switch-game-settings__segmented-hint">
              60 FPS nativo é o mais fluido; 40 FPS usa telas ProMotion 120 Hz
              com menos aquecimento; 30 FPS prioriza bateria.
            </small>
          </>
        ) : (
          <CheckboxField
            label={t("unlock_60fps")}
            checked={config.enable60FPS}
            onChange={() =>
              patchConfig({
                enable60FPS: !config.enable60FPS,
                fpsTarget: !config.enable60FPS ? 60 : 30,
              })
            }
          />
        )}
        <CheckboxField
          label={t("frame_gen")}
          checked={config.ootExperimentalFrameGen}
          onChange={() =>
            patchConfig({
              ootExperimentalFrameGen: !config.ootExperimentalFrameGen,
            })
          }
        />
        {config.ootExperimentalFrameGen && (
          <SelectField
            label="Taxa de Interpolação"
            theme="dark"
            value={String(config.ootFrameGenMaxK)}
            onChange={(e) =>
              patchConfig({
                ootFrameGenMaxK: e.target.value === "2" ? 2 : 4,
              })
            }
            options={[
              { key: "2", value: "2", label: "Fixo 2x (60/120 FPS estáveis)" },
              { key: "4", value: "4", label: "Adaptativo 2x–4x (ProMotion)" },
            ]}
          />
        )}
      </div>

      {/* 3. Modo de Jogo & Desempenho */}
      <div className="switch-game-settings__card">
        <h4>{t("game_mode_title")}</h4>
        <CheckboxField
          label="Modo de Jogo do macOS (Prioridade máxima de CPU/GPU em tela cheia)"
          checked={config.enableGameMode}
          onChange={() =>
            patchConfig({ enableGameMode: !config.enableGameMode })
          }
        />
        <CheckboxField
          label="Exibir Monitor de Desempenho (Metal Performance HUD)"
          checked={config.enableMetalHUD}
          onChange={() =>
            patchConfig({ enableMetalHUD: !config.enableMetalHUD })
          }
        />
      </div>

      {/* 4. Gráficos, Modo do Console & Resolução */}
      <div className="switch-game-settings__card">
        <h4>{t("graphics_title")}</h4>

        <div
          className="switch-game-settings__segmented"
          role="radiogroup"
          aria-label="Modo do Console (Perfil de Operação)"
        >
          <button
            type="button"
            role="radio"
            aria-checked={config.isDockedMode}
            className={cn("switch-game-settings__segmented-btn", {
              active: config.isDockedMode,
            })}
            onClick={() => patchConfig({ isDockedMode: true })}
          >
            Dock (Modo TV · 1080p)
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!config.isDockedMode}
            className={cn("switch-game-settings__segmented-btn", {
              active: !config.isDockedMode,
            })}
            onClick={() => patchConfig({ isDockedMode: false })}
          >
            Portátil (Handheld · 720p)
          </button>
        </div>
        <small className="switch-game-settings__segmented-hint">
          {config.isDockedMode
            ? "Modo Dock: Utiliza perfil gráfico máximo e resolução de renderização (1080p/900p)."
            : "Modo Portátil: Otimizado para menor consumo e resolução de renderização 720p."}
        </small>

        <div className="switch-game-settings__slider-row">
          <span>Escala de Renderização 3D</span>
          <strong>{Math.round(config.renderScale * 100)}%</strong>
        </div>
        <input
          type="range"
          min={0.5}
          max={1.0}
          step={0.05}
          value={config.renderScale}
          onChange={(e) =>
            patchConfig({ renderScale: Number.parseFloat(e.target.value) })
          }
        />
        <div className="switch-game-settings__quick-scales">
          {(isOot ? [0.5, 0.67, 0.89, 1.0] : [0.5, 0.75, 1.0]).map((val) => (
            <Button
              key={val}
              theme="outline"
              size="small"
              onClick={() => patchConfig({ renderScale: val })}
            >
              {val === 1
                ? "100% Nativo"
                : val === 0.67
                  ? "67% (Balanceado)"
                  : val === 0.89
                    ? "89% (720p)"
                    : `${Math.round(val * 100)}%`}
            </Button>
          ))}
        </div>

        <CheckboxField
          label="Upscaling Inteligente (MetalFX Spatial)"
          checked={config.enableMetalFXUpscale}
          onChange={() =>
            patchConfig({
              enableMetalFXUpscale: !config.enableMetalFXUpscale,
            })
          }
        />

        <SelectField
          label="Filtragem Anisotrópica de Texturas"
          theme="dark"
          value={String(config.anisotropicFiltering ?? (isOot ? 16 : 0))}
          onChange={(e) =>
            patchConfig({
              anisotropicFiltering: Number.parseInt(e.target.value, 10) as
                | 0
                | 2
                | 4
                | 8
                | 16,
            })
          }
          options={[
            { key: "0", value: "0", label: "Padrão do Jogo" },
            { key: "2", value: "2", label: "2x" },
            { key: "4", value: "4", label: "4x" },
            { key: "8", value: "8", label: "8x" },
            {
              key: "16",
              value: "16",
              label: "16x (Recomendado · Nitidez Máxima)",
            },
          ]}
        />

        {isOot && (
          <div className="switch-game-settings__oot-box">
            <strong>
              Otimizações Zelda: Ocarina of Time (MetalFX)
            </strong>
            <SelectField
              label="Upscaler Interno do Jogo"
              theme="dark"
              value={config.ootUpscalerMode}
              onChange={(e) =>
                patchConfig({
                  ootUpscalerMode: e.target.value as "off" | "metalfx" | "game",
                })
              }
              options={[
                {
                  key: "metalfx",
                  value: "metalfx",
                  label: "MetalFX (Recomendado · +FPS)",
                },
                { key: "game", value: "game", label: "Original do Jogo" },
                {
                  key: "off",
                  value: "off",
                  label: "Desativado (Nativo)",
                },
              ]}
            />
            <CheckboxField
              label="Texture Memory Saver (Economiza ~400 MB de RAM sem perda de FPS)"
              checked={(config.textureMipSkip ?? 0) >= 512}
              onChange={() =>
                patchConfig({
                  textureMipSkip: (config.textureMipSkip ?? 0) >= 512 ? 0 : 512,
                })
              }
            />
            <CheckboxField
              label="Modo Baixa Memória em Arquivo (Reduz pico de ~13 GB para ~7,8 GB · Macs 8–16 GB)"
              checked={config.oot16GBRamMode}
              onChange={() =>
                patchConfig({ oot16GBRamMode: !config.oot16GBRamMode })
              }
            />
            <CheckboxField
              label="Pipelines Metal 4 + Prebuild (Evita travamentos de compilação)"
              checked={config.enableMetal4Pipelines !== false}
              onChange={() =>
                patchConfig({
                  enableMetal4Pipelines: config.enableMetal4Pipelines === false,
                  enablePipelinePrebuild:
                    config.enableMetal4Pipelines === false,
                })
              }
            />
            <CheckboxField
              label="Motion Blur de Câmera"
              checked={config.ootMotionBlur}
              onChange={() =>
                patchConfig({ ootMotionBlur: !config.ootMotionBlur })
              }
            />
          </div>
        )}
      </div>

      {/* 5. Controles & Multijogador */}
      <div className="switch-game-settings__card">
        <div className="switch-game-settings__card-head">
          <h4>
            <Gamepad2 size={15} /> Controles &amp; Multijogador (
            {configuredSlots.length}/8)
          </h4>
          {config.enableGamepadProfile && configuredSlots.length < 8 && (
            <Button theme="outline" size="small" onClick={handleAddCoopSlot}>
              <PlusCircle size={13} /> Adicionar Controle (Co-op)
            </Button>
          )}
        </div>

        <CheckboxField
          label="Aplicar perfil de remapeamento personalizado neste jogo"
          checked={config.enableGamepadProfile}
          onChange={() =>
            patchConfig({
              enableGamepadProfile: !config.enableGamepadProfile,
            })
          }
        />

        {config.enableGamepadProfile && controllersState && (
          <div className="switch-game-settings__slots">
            {configuredSlots.map((slot) => {
              const assigned =
                config.playerProfileIds?.[String(slot)] ??
                (slot === 0 ? (config.controllerProfileId ?? "") : "");
              return (
                <div key={slot} className="switch-game-settings__slot-row">
                  <Badge>P{slot + 1}</Badge>
                  <SelectField
                    theme="dark"
                    value={assigned}
                    onChange={(e) => handleSetSlotProfile(slot, e.target.value)}
                    options={[
                      {
                        key: "global",
                        value: "",
                        label: `Usar Perfil Global (P${slot + 1})`,
                      },
                      ...controllersState.profiles.map((p) => ({
                        key: p.id,
                        value: p.id,
                        label: p.name,
                      })),
                    ]}
                  />
                  {slot > 0 && (
                    <button
                      type="button"
                      className="switch-game-settings__remove-slot"
                      onClick={() => handleRemoveCoopSlot(slot)}
                      title={t("remove_player")}
                    >
                      <MinusCircle size={15} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6. Idioma do Jogo */}
      <div className="switch-game-settings__card">
        <h4>{t("game_language")}</h4>
        <SelectField
          theme="dark"
          value={config.gameLanguage || supportedLanguages[0] || "en-US"}
          onChange={(e) => patchConfig({ gameLanguage: e.target.value })}
          options={supportedLanguages.map((code) => ({
            key: code,
            value: code,
            label: LANGUAGE_LABELS[code] || code,
          }))}
        />
      </div>

      {/* 7. Modificações (Mods) */}
      <div
        className={cn("switch-game-settings__card", {
          "switch-game-settings__card--drag-over": isDraggingMod,
        })}
        onDragOver={handleModDragOver}
        onDragLeave={handleModDragLeave}
        onDrop={(e) => void handleModDrop(e)}
      >
        <div className="switch-game-settings__card-head">
          <h4>{t("mods_title")}</h4>
          <div className="switch-game-settings__row">
            <Button
              theme="outline"
              size="small"
              onClick={() => window.electron.nxOpenModsFolder(titleId)}
            >
              <FolderOpen size={13} /> Abrir Pasta
            </Button>
            <Button
              theme="primary"
              size="small"
              onClick={async () => {
                const updated =
                  await window.electron.nxInstallModDialog(titleId);
                if (updated) {
                  setMods(updated);
                  showSuccessToast("Mod instalado com sucesso!");
                }
              }}
            >
              <PlusCircle size={13} /> Instalar Mod
            </Button>
          </div>
        </div>

        <div
          className={cn("switch-game-settings__mods-dropzone", {
            "switch-game-settings__mods-dropzone--active": isDraggingMod,
          })}
        >
          {mods.length === 0 ? (
            <>
              <small>Nenhum mod instalado para este jogo.</small>
              <small className="switch-game-settings__mods-dropzone-hint">
                Arraste e solte o mod (.zip ou pasta) aqui para instalar
              </small>
            </>
          ) : (
            <small className="switch-game-settings__mods-dropzone-hint">
              Arraste e solte um novo mod (.zip ou pasta) aqui para instalar
            </small>
          )}
        </div>

        {mods.length > 0 && (
          <div className="switch-game-settings__mods-list">
            {mods.map((mod) => (
              <div key={mod.id} className="switch-game-settings__mod-row">
                <div>
                  <CheckboxField
                    label={mod.name}
                    checked={mod.isEnabled}
                    onChange={async () => {
                      const updated = await window.electron.nxToggleMod(
                        titleId,
                        mod.folderPath
                      );
                      setMods(updated);
                    }}
                  />
                  <div className="switch-game-settings__row">
                    {mod.hasAssetPatches && <Badge>RomFS</Badge>}
                    {mod.hasCodePatches && <Badge>ExeFS</Badge>}
                  </div>
                </div>
                <Button
                  theme="danger"
                  size="small"
                  onClick={async () => {
                    const updated = await window.electron.nxDeleteMod(
                      titleId,
                      mod.folderPath
                    );
                    setMods(updated);
                  }}
                >
                  <Trash2 size={13} />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 8. Salvamento em Nuvem (iCloud) */}
      <div className="switch-game-settings__card">
        <div className="switch-game-settings__card-head">
          <h4>
            <Cloud size={15} /> Salvamento em Nuvem (iCloud)
          </h4>
          <Button
            theme="outline"
            size="small"
            onClick={() => window.electron.nxOpenSaveFolder(titleId)}
          >
            <FolderOpen size={13} /> Pasta de Saves
          </Button>
        </div>

        <CheckboxField
          label={
            iCloudStatus.available
              ? "Sincronizar progresso na nuvem (iCloud Drive)"
              : "iCloud indisponível neste Mac"
          }
          disabled={!iCloudStatus.available}
          checked={iCloudStatus.enabled}
          onChange={handleToggleICloud}
        />
      </div>
    </div>
  );
}
