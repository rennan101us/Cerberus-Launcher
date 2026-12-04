import { useCallback, useEffect, useState } from "react";
import { ArrowsClockwiseIcon, DownloadSimpleIcon, FolderOpenIcon, SparkleIcon, WrenchIcon } from "@phosphor-icons/react";
import type { CrossOverProvisionProgress, HeadBottleDependenciesStatus } from "@types";
import { Button, Checkbox, Chip, DropdownSelect, HorizontalFocusGroup, SegmentedControl, Typography, VerticalFocusGroup } from "../../../components";
import { useBigPictureToast, useUserPreferences } from "../../../hooks";
import { SettingsSection } from "../settings-section";
import { COMPATIBILITY_MACOS_PRIMARY_FOCUS_ID } from "./macos-blood-wine-section-part-1";
import type { BottleStrategy } from "./macos-blood-wine-section-part-1";

export function MacOsBloodWineSettingsSection() {
  const userPreferences = useUserPreferences();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [installed, setInstalled] = useState(false);
  const [version, setVersion] = useState<string>("");
  const [deps, setDeps] = useState<HeadBottleDependenciesStatus | null>(null);
  const [provisionProgress, setProvisionProgress] =
    useState<CrossOverProvisionProgress | null>(null);
  const [busy, setBusy] = useState(false);

  const [bottleStrategy, setBottleStrategy] = useState<BottleStrategy>(
    (userPreferences?.bottleStrategy as BottleStrategy) || "shared"
  );

  useEffect(() => {
    if (
      userPreferences?.bottleStrategy === "shared" ||
      userPreferences?.bottleStrategy === "per_game"
    ) {
      setBottleStrategy(userPreferences.bottleStrategy);
    }
  }, [userPreferences?.bottleStrategy]);
  const [backend, setBackend] = useState("d3dmetal");
  const [syncMode, setSyncMode] = useState("msync");
  const [windowsVersion, setWindowsVersion] = useState("win11");
  const [rosettaAvx, setRosettaAvx] = useState(true);
  const [sdlGamepadEnabled, setSdlGamepadEnabled] = useState(true);
  const [tlsModernEnabled, setTlsModernEnabled] = useState(true);
  const [metalHud, setMetalHud] = useState(false);
  const [highResolutionMode, setHighResolutionMode] = useState(false);

  const loadStatus = useCallback(async (fetchRemote = false) => {
    try {
      const [status, headDeps, bottleCfg] = await Promise.all([
        window.electron?.getCrossOverStatus?.(fetchRemote),
        window.electron?.getHeadBottleDependenciesStatus?.(),
        window.electron?.getRedWineBottleConfig?.(),
      ]);
      if (status) {
        setInstalled(Boolean(status.installed));
        setVersion(status.version || "");
      }
      if (headDeps) setDeps(headDeps);
      if (bottleCfg) {
        const raw = bottleCfg as unknown as Record<string, unknown>;
        if (typeof raw.graphicsBackend === "string")
          setBackend(raw.graphicsBackend);
        if (typeof raw.syncMode === "string") setSyncMode(raw.syncMode);
        if (typeof raw.windowsVersion === "string")
          setWindowsVersion(raw.windowsVersion);
        if (typeof raw.rosettaAvx === "boolean") setRosettaAvx(raw.rosettaAvx);
        if (typeof raw.sdlGamepadEnabled === "boolean")
          setSdlGamepadEnabled(raw.sdlGamepadEnabled);
        if (typeof raw.tlsModernEnabled === "boolean")
          setTlsModernEnabled(raw.tlsModernEnabled);
        if (typeof raw.metalHud === "boolean") setMetalHud(raw.metalHud);
        if (typeof raw.highResolutionMode === "boolean")
          setHighResolutionMode(raw.highResolutionMode);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadStatus(false);
    const unsub = window.electron?.onCrossOverProvisionProgress?.((prog) => {
      setProvisionProgress(prog);
      if (prog.phase === "done" || prog.phase === "error") {
        setBusy(false);
        void loadStatus(false);
      }
    });
    return () => {
      unsub?.();
    };
  }, [loadStatus]);

  const saveBottleConfig = useCallback(
    async (patch: Record<string, unknown>, msg = "Configuração Blood Wine atualizada") => {
      try {
        await window.electron?.saveRedWineBottleConfig?.(patch);
        showSuccessToast(msg);
      } catch {
        showErrorToast("Erro ao salvar configuração Blood Wine");
      }
    },
    [showErrorToast, showSuccessToast]
  );

  const handleProvisionRedWine = useCallback(async () => {
    setBusy(true);
    try {
      const st = await window.electron?.getCrossOverStatus?.(true);
      if (!st?.installed) {
        await window.electron?.installCrossOverDemo?.();
      }
      const res = await window.electron?.provisionHeadBottleDependencies?.();
      if (res?.success) {
        await saveBottleConfig(
          {
            graphicsBackend: "d3dmetal",
            syncMode: "msync",
            windowsVersion: "win11",
            rosettaAvx: true,
            sdlGamepadEnabled: true,
            tlsModernEnabled: true,
          },
          "Blood Wine e dependências verificados/instalados!"
        );
      }
      await loadStatus(false);
    } catch {
      showErrorToast("Falha ao provisionar Blood Wine e dependências");
    } finally {
      setBusy(false);
    }
  }, [loadStatus, saveBottleConfig, showErrorToast]);

  const handleSelectCrossOverApp = useCallback(async () => {
    try {
      const picked = await window.electron?.showOpenDialog?.({
        properties: ["openFile"],
        filters: [{ name: "Aplicativo macOS", extensions: ["app"] }],
        defaultPath: "/Applications",
      });
      if (picked?.filePaths?.[0]) {
        await window.electron?.setCustomCrossOverAppPath?.(picked.filePaths[0]);
        await loadStatus(true);
        showSuccessToast("CrossOver 26.3 / Preview selecionado com sucesso");
      }
    } catch {
      showErrorToast("Erro ao selecionar aplicativo CrossOver");
    }
  }, [loadStatus, showErrorToast, showSuccessToast]);

  const handleReapplyOptimal = useCallback(async () => {
    setBackend("d3dmetal");
    setSyncMode("msync");
    setWindowsVersion("win11");
    setRosettaAvx(true);
    setMetalHud(false);
    setHighResolutionMode(false);
    setSdlGamepadEnabled(true);
    setTlsModernEnabled(true);
    await saveBottleConfig(
      {
        graphicsBackend: "d3dmetal",
        syncMode: "msync",
        windowsVersion: "win11",
        rosettaAvx: true,
        metalHud: false,
        highResolutionMode: false,
        sdlGamepadEnabled: true,
        tlsModernEnabled: true,
      },
      "Padrões ideais reaplicados com sucesso"
    );
    await loadStatus(false);
  }, [loadStatus, saveBottleConfig]);

  const handleLaunchTool = useCallback(
    async (tool: "winecfg" | "joy" | "reboot" | "taskmgr" | "inetcpl") => {
      try {
        await window.electron?.launchRedWineControlPanelTool?.(tool);
        showSuccessToast(`Ferramenta ${tool} iniciada`);
      } catch {
        showErrorToast(`Falha ao abrir ${tool}`);
      }
    },
    [showErrorToast, showSuccessToast]
  );

  return (
    <VerticalFocusGroup regionId="settings-macos-blood-wine">
      <SettingsSection
        title="Modo de Organização de Bottles"
        description="Escolha se todos os jogos Windows compartilham uma única garrafa principal ou se cada jogo cria sua própria bottle isolada."
      >
        <SegmentedControl<BottleStrategy>
          focusId="settings-bw-bottle-strategy"
          value={bottleStrategy}
          onValueChange={(val) => {
            setBottleStrategy(val);
            void window.electron?.updateUserPreferences?.({
              bottleStrategy: val,
            });
            showSuccessToast(
              val === "shared"
                ? "Modo: 1 Bottle para todos os jogos (Recomendado)"
                : "Modo: 1 Bottle por jogo"
            );
          }}
          options={[
            { value: "shared", label: "1 Bottle para todos (Recomendado)" },
            { value: "per_game", label: "1 Bottle por jogo" },
          ]}
        />
      </SettingsSection>

      <SettingsSection
        title="Blood Wine & Dependências (macOS)"
        description="Instale ou verifique o motor CrossOver (26.3 / Preview) e as dependências essenciais (VC++, DirectX, Steam, Epic)."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Chip
              label={
                installed
                  ? `Blood Wine ${version ? `v${version}` : "Instalado"}`
                  : "Motor não instalado"
              }
            />
            {deps ? (
              <>
                <Chip label={`VC++: ${deps.vcredist ? "OK" : "Pendente"}`} />
                <Chip label={`DirectX: ${deps.directx ? "OK" : "Pendente"}`} />
                <Chip label={`Steam: ${deps.steam ? "OK" : "Pendente"}`} />
                <Chip label={`Epic: ${deps.epic ? "OK" : "Pendente"}`} />
              </>
            ) : null}
          </div>

          {provisionProgress?.message ? (
            <Typography color="secondary">
              {provisionProgress.message} ({Math.round(provisionProgress.progress ?? 0)}%)
            </Typography>
          ) : null}

          <HorizontalFocusGroup regionId="settings-blood-wine-actions">
            <Button
              focusId={COMPATIBILITY_MACOS_PRIMARY_FOCUS_ID}
              variant="primary"
              loading={busy}
              icon={<DownloadSimpleIcon size={18} />}
              onClick={() => void handleProvisionRedWine()}
            >
              Instalar / Verificar Blood Wine e Dependências
            </Button>
            <Button
              focusId="settings-blood-wine-select-crossover"
              variant="secondary"
              icon={<FolderOpenIcon size={18} />}
              onClick={() => void handleSelectCrossOverApp()}
            >
              Selecionar CrossOver 26.3 / Preview
            </Button>
            <Button
              focusId="settings-blood-wine-reapply"
              variant="secondary"
              icon={<SparkleIcon size={18} />}
              onClick={() => void handleReapplyOptimal()}
            >
              Reaplicar Padrões Ideais
            </Button>
            <Button
              focusId="settings-blood-wine-refresh"
              variant="secondary"
              icon={<ArrowsClockwiseIcon size={18} />}
              onClick={() => void loadStatus(true)}
            >
              Atualizar
            </Button>
          </HorizontalFocusGroup>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Configuração do Ambiente"
        description="Ajuste backend gráfico, sincronização, versão do Windows e flags essenciais de compatibilidade."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <DropdownSelect
            focusId="settings-blood-wine-backend"
            label="Backend Gráfico"
            value={backend}
            onValueChange={(val) => {
              setBackend(val);
              void saveBottleConfig({ graphicsBackend: val });
            }}
            options={[
              { value: "d3dmetal", label: "D3DMetal (Game Porting Toolkit)" },
              { value: "dxmt", label: "DXMT (Metal Direct3D 11)" },
              { value: "dxvk", label: "DXVK (Vulkan / MoltenVK)" },
              { value: "wined3d", label: "WineD3D (OpenGL)" },
            ]}
          />

          <DropdownSelect
            focusId="settings-blood-wine-sync"
            label="Modo de Sincronização"
            value={syncMode}
            onValueChange={(val) => {
              setSyncMode(val);
              void saveBottleConfig({ syncMode: val });
            }}
            options={[
              { value: "msync", label: "MSync (Recomendado macOS)" },
              { value: "esync", label: "ESync" },
              { value: "none", label: "Desativado" },
            ]}
          />

          <DropdownSelect
            focusId="settings-blood-wine-winver"
            label="Versão do Windows"
            value={windowsVersion}
            onValueChange={(val) => {
              setWindowsVersion(val);
              void saveBottleConfig({ windowsVersion: val });
            }}
            options={[
              { value: "win11", label: "Windows 11" },
              { value: "win10", label: "Windows 10" },
              { value: "win7", label: "Windows 7" },
            ]}
          />

          <Checkbox
            focusId="settings-blood-wine-rosetta"
            block
            label="ROSETTA_ADVERTISE_AVX (AVX ADVERTISE ROSETTA)"
            secondaryText="Habilita instruções AVX/AVX2 via Rosetta 2 para jogos modernos."
            checked={rosettaAvx}
            onChange={(checked) => {
              setRosettaAvx(checked);
              void saveBottleConfig({ rosettaAvx: checked });
            }}
          />

          <Checkbox
            focusId="settings-blood-wine-sdl"
            block
            label="Controles de Jogos via SDL / Map Controllers (joy.cpl)"
            secondaryText="Ativa mapeamento nativo de controles Xbox, DualSense e Switch Pro via SDL."
            checked={sdlGamepadEnabled}
            onChange={(checked) => {
              setSdlGamepadEnabled(checked);
              void saveBottleConfig({ sdlGamepadEnabled: checked });
            }}
          />

          <Checkbox
            focusId="settings-blood-wine-tls"
            block
            label="Protocolos TLS 1.1 / 1.2+ Modernos (inetcpl.cpl)"
            secondaryText="Garante conexão segura para launchers, login e serviços online dentro do Wine."
            checked={tlsModernEnabled}
            onChange={(checked) => {
              setTlsModernEnabled(checked);
              void saveBottleConfig({ tlsModernEnabled: checked });
            }}
          />

          <Checkbox
            focusId="settings-blood-wine-retina"
            block
            label="Modo Retina (HiDPI)"
            secondaryText="Renderiza jogos em resolução nativa Retina no macOS."
            checked={highResolutionMode}
            onChange={(checked) => {
              setHighResolutionMode(checked);
              void saveBottleConfig({ highResolutionMode: checked });
            }}
          />

          <Checkbox
            focusId="settings-blood-wine-metal-hud"
            block
            label="Exibir Metal HUD"
            secondaryText="Mostra contador de FPS, GPU e memória do Metal durante o jogo."
            checked={metalHud}
            onChange={(checked) => {
              setMetalHud(checked);
              void saveBottleConfig({ metalHud: checked });
            }}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Painel de Controle Wine"
        description="Abra utilitários nativos da garrafa Blood Wine."
      >
        <HorizontalFocusGroup regionId="settings-blood-wine-tools">
          <Button
            focusId="settings-bw-tool-winecfg"
            variant="secondary"
            size="small"
            icon={<WrenchIcon size={16} />}
            onClick={() => void handleLaunchTool("winecfg")}
          >
            Winecfg
          </Button>
          <Button
            focusId="settings-bw-tool-joy"
            variant="secondary"
            size="small"
            onClick={() => void handleLaunchTool("joy")}
          >
            joy.cpl (Controles)
          </Button>
          <Button
            focusId="settings-bw-tool-inetcpl"
            variant="secondary"
            size="small"
            onClick={() => void handleLaunchTool("inetcpl")}
          >
            inetcpl.cpl (TLS)
          </Button>
          <Button
            focusId="settings-bw-tool-taskmgr"
            variant="secondary"
            size="small"
            onClick={() => void handleLaunchTool("taskmgr")}
          >
            Task Manager
          </Button>
          <Button
            focusId="settings-bw-tool-reboot"
            variant="secondary"
            size="small"
            onClick={() => void handleLaunchTool("reboot")}
          >
            Reiniciar Bottle
          </Button>
        </HorizontalFocusGroup>
      </SettingsSection>
    </VerticalFocusGroup>
  );
}
