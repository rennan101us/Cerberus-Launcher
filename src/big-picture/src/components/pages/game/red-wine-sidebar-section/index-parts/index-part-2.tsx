import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircleIcon, QuestionIcon, SlidersHorizontalIcon, WarningCircleIcon, XCircleIcon } from "@phosphor-icons/react";
import type { MacCompatibilityReport, MacHardwareSpecs } from "@types";
import { evaluateMacGameCompatibility } from "@renderer/pages/game-details/sidebar/mac-hardware-compatibility";
import { Button, Checkbox, DropdownSelect, FocusItem, Typography, VerticalFocusGroup } from "../../../../common";
import { useBigPictureToast } from "../../../../../hooks";
import "../styles.scss";
import { FALLBACK_COMPAT_REPORT } from "./index-part-1";
import type { RedWineSidebarSectionProps } from "./index-part-1";

export function RedWineSidebarSection({
  shop,
  objectId,
  game,
  pcRequirements,
  focusNavigationOrder = 0,
  focusNavigationOverrides,
}: Readonly<RedWineSidebarSectionProps>) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const initial = game?.macOSCompatibility;

  const [hardwareSpecs, setHardwareSpecs] = useState<MacHardwareSpecs | null>(
    null
  );
  const [compatReport, setCompatReport] =
    useState<MacCompatibilityReport | null>(null);
  const [chipName, setChipName] = useState("Apple Silicon");
  const [ramGB, setRamGB] = useState(16);
  const [cpuCores, setCpuCores] = useState(10);
  const [gpuCores, setGpuCores] = useState(10);

  const [runtimeEngine, setRuntimeEngine] = useState<"bloodwine" | "crossover">(
    initial?.runtimeEngine === "crossover" ? "crossover" : "bloodwine"
  );
  const [backend, setBackend] = useState(
    initial?.graphicsBackend || "d3dmetal"
  );
  const [syncMode, setSyncMode] = useState(initial?.syncMode || "msync");
  const [frameGen, setFrameGen] = useState<"off" | "2x" | "3x">(
    initial?.frameGeneration === "2x" || initial?.frameGeneration === "3x"
      ? initial.frameGeneration
      : "off"
  );
  const [translation, setTranslation] = useState<"rosetta" | "fex">(
    initial?.translationLayer === "fex" ? "fex" : "rosetta"
  );
  const [language, setLanguage] = useState(
    initial?.preferredLanguage || "default"
  );
  const [rosettaAvx, setRosettaAvx] = useState(initial?.rosettaAvx ?? true);
  const [retina, setRetina] = useState(initial?.highResolutionMode ?? false);
  const [metalHud, setMetalHud] = useState(initial?.metalHud ?? false);
  const [dlssToMetalFx, setDlssToMetalFx] = useState(
    initial?.dlssToMetalFx ?? true
  );
  const [forceVsync, setForceVsync] = useState(initial?.forceVsync ?? false);
  const [gameMode, setGameMode] = useState(initial?.gameMode ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const compat = game?.macOSCompatibility;
    if (!compat) return;
    setRuntimeEngine(
      compat.runtimeEngine === "crossover" ? "crossover" : "bloodwine"
    );
    setBackend(compat.graphicsBackend || "d3dmetal");
    setSyncMode(compat.syncMode || "msync");
    setFrameGen(
      compat.frameGeneration === "2x" || compat.frameGeneration === "3x"
        ? compat.frameGeneration
        : "off"
    );
    setTranslation(compat.translationLayer === "fex" ? "fex" : "rosetta");
    setLanguage(compat.preferredLanguage || "default");
    setRosettaAvx(compat.rosettaAvx ?? true);
    setRetina(compat.highResolutionMode ?? false);
    setMetalHud(compat.metalHud ?? false);
    setDlssToMetalFx(compat.dlssToMetalFx ?? true);
    setForceVsync(compat.forceVsync ?? false);
    setGameMode(compat.gameMode ?? true);
  }, [game?.id, game?.macOSCompatibility]);

  useEffect(() => {
    window.electron
      ?.nxGetSystemHardwareInfo?.()
      .then((hw) => {
        if (!hw) return;
        if (hw.chipName) setChipName(hw.chipName);
        if (hw.physicalRamGB) setRamGB(hw.physicalRamGB);
        if (hw.coreCount) setCpuCores(hw.coreCount);
      })
      .catch(() => {});

    window.electron
      ?.getMacHardwareSpecs?.()
      .then((specs) => {
        if (!specs) return;
        setHardwareSpecs(specs);
        const raw = specs as unknown as Record<string, unknown>;
        if (typeof raw.chipName === "string" && raw.chipName)
          setChipName(raw.chipName);
        if (typeof raw.ramGB === "number") setRamGB(raw.ramGB);
        if (typeof raw.cpuCoresTotal === "number")
          setCpuCores(raw.cpuCoresTotal);
        else if (typeof raw.cpuCores === "number") setCpuCores(raw.cpuCores);
        if (typeof raw.gpuCores === "number") setGpuCores(raw.gpuCores);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const title = game?.title;
    if (!title) return;
    let cancelled = false;
    window.electron
      ?.getMacCompatibility?.(
        title,
        shop === "steam" ? objectId : undefined
      )
      .then((report) => {
        if (!cancelled && report) setCompatReport(report);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [game?.title, objectId, shop]);

  const compatibilityEvaluation = useMemo(() => {
    if (!hardwareSpecs) return null;
    return evaluateMacGameCompatibility({
      hardware: hardwareSpecs,
      report: compatReport ?? FALLBACK_COMPAT_REPORT,
      pcRequirements,
    });
  }, [compatReport, hardwareSpecs, pcRequirements]);

  const handleApply = useCallback(async () => {
    setSaving(true);
    try {
      await window.electron?.updateCrossOverSettings?.(shop, objectId, {
        runtimeEngine,
        graphicsBackend: backend as "d3dmetal" | "dxmt" | "dxvk" | "wined3d",
        syncMode: syncMode as "msync" | "esync" | "none",
        frameGeneration: frameGen,
        translationLayer: translation,
        preferredLanguage: language,
        rosettaAvx,
        highResolutionMode: retina,
        metalHud,
        dlssToMetalFx,
        forceVsync,
        gameMode,
      });
      globalThis.window.dispatchEvent(new Event("library-update"));
      showSuccessToast(
        `Configuração Blood Wine aplicada para ${game?.title || "o jogo"}`
      );
    } catch {
      showErrorToast("Erro ao aplicar configuração no Blood Wine");
    } finally {
      setSaving(false);
    }
  }, [
    backend,
    dlssToMetalFx,
    forceVsync,
    frameGen,
    game?.title,
    gameMode,
    language,
    metalHud,
    objectId,
    retina,
    rosettaAvx,
    runtimeEngine,
    shop,
    showErrorToast,
    showSuccessToast,
    syncMode,
    translation,
  ]);

  const verdict = compatibilityEvaluation?.verdict ?? "unknown";
  const verdictIcon =
    verdict === "unsupported" ? (
      <XCircleIcon size={24} weight="fill" color="#f87171" />
    ) : verdict === "playable" ? (
      <WarningCircleIcon size={24} weight="fill" color="#fbbf24" />
    ) : verdict === "unknown" ? (
      <QuestionIcon size={24} weight="fill" color="#94a3b8" />
    ) : (
      <CheckCircleIcon size={24} weight="fill" color="#34d399" />
    );

  return (
    <VerticalFocusGroup
      regionId="game-sidebar-red-wine"
      navigationOrder={focusNavigationOrder}
      navigationOverrides={focusNavigationOverrides}
      asChild
    >
      <section className="game-page__sidebar-section bp-rw-sidebar">
      <Typography variant="h5">Configuração Recomendada (Blood Wine)</Typography>

      <div className="bp-rw-sidebar__compat-box">
        <div className="bp-rw-sidebar__compat-header">
          {verdictIcon}
          <div>
            <div className="bp-rw-sidebar__compat-title">
              {compatibilityEvaluation?.verdictTitle ??
                "Verificando compatibilidade..."}
            </div>
            <div className="bp-rw-sidebar__compat-sub">
              {compatibilityEvaluation?.verdictSubtitle ??
                `Hardware detectado: ${chipName} (${ramGB} GB)`}
            </div>
          </div>
        </div>

        <div className="bp-rw-sidebar__hw-grid">
          <FocusItem id="bp-rw-hw-chip" asChild>
            <div className="bp-rw-sidebar__hw-card" tabIndex={-1}>
              <span className="bp-rw-sidebar__hw-label">Chip</span>
              <span className="bp-rw-sidebar__hw-val">{chipName}</span>
            </div>
          </FocusItem>
          <FocusItem id="bp-rw-hw-ram" asChild>
            <div className="bp-rw-sidebar__hw-card" tabIndex={-1}>
              <span className="bp-rw-sidebar__hw-label">RAM</span>
              <span className="bp-rw-sidebar__hw-val">{ramGB} GB</span>
            </div>
          </FocusItem>
          <FocusItem id="bp-rw-hw-cpu" asChild>
            <div className="bp-rw-sidebar__hw-card" tabIndex={-1}>
              <span className="bp-rw-sidebar__hw-label">CPU Cores</span>
              <span className="bp-rw-sidebar__hw-val">{cpuCores} Cores</span>
            </div>
          </FocusItem>
          <FocusItem id="bp-rw-hw-gpu" asChild>
            <div className="bp-rw-sidebar__hw-card" tabIndex={-1}>
              <span className="bp-rw-sidebar__hw-label">GPU Cores</span>
              <span className="bp-rw-sidebar__hw-val">{gpuCores} Cores</span>
            </div>
          </FocusItem>
        </div>
      </div>

      {game?.executablePath ? (
        <>
          <DropdownSelect
            focusId="bp-rw-runtime-engine"
            label="Runtime Windows"
            value={runtimeEngine}
            onValueChange={(v) =>
              setRuntimeEngine(v === "crossover" ? "crossover" : "bloodwine")
            }
            options={[
              {
                value: "bloodwine",
                label: "BloodWine (Wine baseado no CrossOver 26.3)",
              },
              {
                value: "crossover",
                label: "CrossOver do usuário (26.3+ / Preview)",
              },
            ]}
          />

          <DropdownSelect
            focusId="bp-rw-backend"
            label="Backend"
            value={backend}
            onValueChange={setBackend}
            options={[
              { value: "d3dmetal", label: "D3DMetal" },
              { value: "dxmt", label: "DXMT" },
              { value: "dxvk", label: "DXVK" },
              { value: "wined3d", label: "WineD3D" },
            ]}
          />

          <DropdownSelect
            focusId="bp-rw-sync"
            label="Sincronização"
            value={syncMode}
            onValueChange={setSyncMode}
            options={[
              { value: "msync", label: "MSync" },
              { value: "esync", label: "ESync" },
              { value: "none", label: "Off" },
            ]}
          />

          <DropdownSelect
            focusId="bp-rw-framegen"
            label="Frame Gen"
            value={frameGen}
            onValueChange={(v) => setFrameGen(v as "off" | "2x" | "3x")}
            options={[
              { value: "off", label: "Off" },
              { value: "2x", label: "2x (MetalFX)" },
              { value: "3x", label: "3x (MetalFX)" },
            ]}
          />

          <DropdownSelect
            focusId="bp-rw-translation"
            label="Tradução"
            value={translation}
            onValueChange={(v) => setTranslation(v as "rosetta" | "fex")}
            options={[
              { value: "rosetta", label: "Rosetta 2" },
              { value: "fex", label: "FEX (x86_64)" },
            ]}
          />

          <DropdownSelect
            focusId="bp-rw-language"
            label="Idioma"
            value={language}
            onValueChange={setLanguage}
            options={[
              { value: "default", label: "Padrão" },
              { value: "pt-BR", label: "Português (Brasil)" },
              { value: "en-US", label: "English" },
            ]}
          />

          <div className="bp-rw-sidebar__checks">
            <Checkbox
              focusId="bp-rw-avx"
              label="Rosetta AVX"
              checked={rosettaAvx}
              onChange={setRosettaAvx}
            />
            <Checkbox
              focusId="bp-rw-retina"
              label="Retina"
              checked={retina}
              onChange={setRetina}
            />
            <Checkbox
              focusId="bp-rw-hud"
              label="Metal HUD"
              checked={metalHud}
              onChange={setMetalHud}
            />
            <Checkbox
              focusId="bp-rw-dlss"
              label="DLSS → MetalFX"
              checked={dlssToMetalFx}
              onChange={setDlssToMetalFx}
            />
            <Checkbox
              focusId="bp-rw-vsync"
              label="Force V-Sync"
              checked={forceVsync}
              onChange={setForceVsync}
            />
            <Checkbox
              focusId="bp-rw-gamemode"
              label="Game Mode"
              checked={gameMode}
              onChange={setGameMode}
            />
          </div>

          <Button
            focusId="bp-rw-apply"
            variant="primary"
            loading={saving}
            icon={<SlidersHorizontalIcon size={18} />}
            onClick={() => void handleApply()}
          >
            Aplicar no Blood Wine
          </Button>
        </>
      ) : null}
      </section>
    </VerticalFocusGroup>
  );
}
