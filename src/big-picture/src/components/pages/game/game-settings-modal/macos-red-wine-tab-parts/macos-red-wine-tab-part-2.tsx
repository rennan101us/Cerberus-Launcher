import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowsCounterClockwiseIcon, PlusIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { Button, Checkbox, DropdownSelect, FocusItem, HorizontalFocusGroup, Input, Typography, VerticalFocusGroup } from "../../../../common";
import { useBigPictureToast } from "../../../../../hooks";
import { useVirtualKeyboardStore } from "../../../../../stores/virtual-keyboard.store";
import { DEFAULT_BOTTLE_NAME, normalizeBottleName, serializeEnvVars, parseEnvVars, GAME_MACOS_RED_WINE_PRIMARY_CONTROL_ID, ENV_PRESETS } from "./macos-red-wine-tab-part-1";
import type { GameMacOsRedWineSettingsTabProps } from "./macos-red-wine-tab-part-1";

export function GameMacOsRedWineSettingsTab({
  game,
}: Readonly<GameMacOsRedWineSettingsTabProps>) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const initial = game.macOSCompatibility;

  const [bottles, setBottles] = useState<string[]>([DEFAULT_BOTTLE_NAME]);
  const [bottleName, setBottleName] = useState(() =>
    normalizeBottleName(initial?.bottleName)
  );
  const [newBottleName, setNewBottleName] = useState("");
  const [creatingBottle, setCreatingBottle] = useState(false);

  const [commandOptions, setCommandOptions] = useState(
    game.launchOptions || ""
  );
  const [envText, setEnvText] = useState(() =>
    serializeEnvVars(initial?.environmentVariables)
  );

  const [backend, setBackend] = useState(
    initial?.graphicsBackend || "d3dmetal"
  );
  const [syncMode, setSyncMode] = useState(initial?.syncMode || "msync");
  const [frameGen, setFrameGen] = useState<"off" | "2x" | "3x">(
    (initial?.frameGeneration as "off" | "2x" | "3x") || "off"
  );
  const [translation, setTranslation] = useState<"rosetta" | "fex">(
    initial?.translationLayer === "fex" ? "fex" : "rosetta"
  );
  const envTextareaRef = useRef<HTMLTextAreaElement | null>(null);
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

  const loadBottles = useCallback(async () => {
    try {
      const status = await window.electron?.getCrossOverStatus?.(true);
      if (status?.bottles && status.bottles.length > 0) {
        const cleaned = status.bottles
          .map((name) => normalizeBottleName(name))
          .filter(Boolean);
        const merged = Array.from(
          new Set([
            DEFAULT_BOTTLE_NAME,
            ...cleaned,
            normalizeBottleName(initial?.bottleName),
          ])
        );
        setBottles(merged);
      }
    } catch {
      // ignore
    }
  }, [initial?.bottleName]);

  useEffect(() => {
    setBottleName(normalizeBottleName(initial?.bottleName));
  }, [game.id, initial?.bottleName]);

  useEffect(() => {
    void loadBottles();
  }, [loadBottles]);

  const bottleOptions = useMemo(
    () =>
      Array.from(
        new Set([
          DEFAULT_BOTTLE_NAME,
          ...bottles.map((name) => normalizeBottleName(name)),
          normalizeBottleName(bottleName),
        ])
      ).map((name) => ({ value: name, label: name })),
    [bottleName, bottles]
  );

  const handleCreateBottle = useCallback(async () => {
    const clean = newBottleName.trim();
    if (!clean) return;
    setCreatingBottle(true);
    try {
      await window.electron?.createCrossOverBottle?.(clean);
      setBottles((prev) => Array.from(new Set([...prev, clean])));
      setBottleName(clean);
      setNewBottleName("");
      showSuccessToast(`Bottle "${clean}" criada e selecionada!`);
    } catch {
      showErrorToast("Erro ao criar nova Bottle no Blood Wine");
    } finally {
      setCreatingBottle(false);
    }
  }, [newBottleName, showErrorToast, showSuccessToast]);

  const handleAppendEnvPreset = useCallback((preset: string) => {
    setEnvText((prev) => {
      const lines = prev
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const key = preset.split("=")[0];
      const filtered = lines.filter((l) => !l.startsWith(`${key}=`));
      return [...filtered, preset].join("\n");
    });
  }, []);

  const handleApply = useCallback(async () => {
    setSaving(true);
    try {
      const parsedEnv = parseEnvVars(envText);
      await window.electron?.updateCrossOverSettings?.(
        game.shop,
        game.objectId,
        {
          bottleName: bottleName.trim() || "Cerberus Bottle",
          graphicsBackend: backend as "d3dmetal" | "dxmt" | "dxvk" | "wined3d",
          syncMode: syncMode as "msync" | "esync" | "none",
          frameGeneration: frameGen,
          translationLayer: translation,
          rosettaAvx,
          highResolutionMode: retina,
          metalHud,
          dlssToMetalFx,
          forceVsync,
          gameMode,
          preferredLanguage: language,
          environmentVariables: parsedEnv,
        }
      );
      await window.electron?.updateLaunchOptions?.(
        game.shop,
        game.objectId,
        commandOptions.trim() || null
      );
      globalThis.window.dispatchEvent(new Event("library-update"));
      showSuccessToast(
        `Configurações Blood Wine aplicadas para ${game.title}`
      );
    } catch {
      showErrorToast("Erro ao salvar configurações do Blood Wine");
    } finally {
      setSaving(false);
    }
  }, [
    backend,
    bottleName,
    commandOptions,
    dlssToMetalFx,
    envText,
    forceVsync,
    frameGen,
    game.objectId,
    game.shop,
    game.title,
    gameMode,
    language,
    metalHud,
    retina,
    rosettaAvx,
    showErrorToast,
    showSuccessToast,
    syncMode,
    translation,
  ]);

  const handleReset = useCallback(async () => {
    setBottleName(DEFAULT_BOTTLE_NAME);
    setCommandOptions("");
    setEnvText("");
    setBackend("d3dmetal");
    setSyncMode("msync");
    setFrameGen("off");
    setTranslation("rosetta");
    setLanguage("default");
    setRosettaAvx(true);
    setRetina(false);
    setMetalHud(false);
    setDlssToMetalFx(true);
    setForceVsync(false);
    setGameMode(true);

    setSaving(true);
    try {
      await window.electron?.updateCrossOverSettings?.(
        game.shop,
        game.objectId,
        {
          bottleName: DEFAULT_BOTTLE_NAME,
          graphicsBackend: "d3dmetal",
          syncMode: "msync",
          frameGeneration: "off",
          translationLayer: "rosetta",
          rosettaAvx: true,
          highResolutionMode: false,
          metalHud: false,
          dlssToMetalFx: true,
          forceVsync: false,
          gameMode: true,
          preferredLanguage: "default",
          environmentVariables: {},
        }
      );
      await window.electron?.updateLaunchOptions?.(
        game.shop,
        game.objectId,
        null
      );
      globalThis.window.dispatchEvent(new Event("library-update"));
      showSuccessToast(
        `Padrões Blood Wine restaurados para ${game.title}`
      );
    } catch {
      showErrorToast("Erro ao restaurar padrões do Blood Wine");
    } finally {
      setSaving(false);
    }
  }, [game.objectId, game.shop, game.title, showErrorToast, showSuccessToast]);

  return (
    <VerticalFocusGroup regionId="game-settings-blood-wine-tab" asChild>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 16,
          padding: "4px 4px 20px",
          overflowY: "auto",
          maxHeight: "100%",
        }}
      >
        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: "var(--secondary)",
            border: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <Typography variant="h5">Utilizar Garrafa (Bottle)</Typography>
          <DropdownSelect
            focusId={GAME_MACOS_RED_WINE_PRIMARY_CONTROL_ID}
            label="Bottle selecionada"
            value={bottleName}
            onValueChange={setBottleName}
            options={bottleOptions}
          />
          <HorizontalFocusGroup regionId="bp-modal-bw-new-bottle-row" asChild>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
              <div style={{ flex: 1 }}>
                <Input
                  focusId="bp-modal-bw-new-bottle-input"
                  value={newBottleName}
                  onChange={(e) => setNewBottleName(e.target.value)}
                  placeholder={`Nova bottle para ${game.title}...`}
                />
              </div>
              <Button
                focusId="bp-modal-bw-create-bottle"
                variant="secondary"
                size="small"
                loading={creatingBottle}
                disabled={!newBottleName.trim()}
                icon={<PlusIcon size={15} />}
                onClick={() => void handleCreateBottle()}
              >
                Criar Bottle
              </Button>
            </div>
          </HorizontalFocusGroup>
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: "var(--secondary)",
            border: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <Typography variant="h5">
            Opções de Comando & Variáveis de Ambiente
          </Typography>
          <Input
            focusId="bp-modal-bw-command-options"
            label="Opções de comando (ex: -dx11 -novid -fullscreen)"
            value={commandOptions}
            onChange={(e) => setCommandOptions(e.target.value)}
            placeholder="-dx11 -windowed ..."
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <label
                style={{ fontSize: 13, color: "rgba(255,255,255,0.72)" }}
              >
                Variáveis de ambiente (uma por linha, CHAVE=VALOR)
              </label>
              <HorizontalFocusGroup regionId="bp-modal-bw-env-presets" asChild>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {ENV_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      focusId={`bp-modal-bw-preset-${preset.split("=")[0]}`}
                      variant="secondary"
                      size="small"
                      onClick={() => handleAppendEnvPreset(preset)}
                    >
                      + {preset.split("=")[0]}
                    </Button>
                  ))}
                </div>
              </HorizontalFocusGroup>
            </div>
            <FocusItem
              id="bp-modal-bw-env-textarea"
              actions={{
                primary: () => {
                  const el = envTextareaRef.current;
                  if (!el) return;
                  el.focus();
                  useVirtualKeyboardStore.getState().openKeyboard?.(el);
                },
              }}
            >
              <textarea
                ref={envTextareaRef}
                rows={3}
                value={envText}
                onChange={(e) => setEnvText(e.target.value)}
                placeholder={"MTL_HUD_ENABLED=1\nROSETTA_ADVERTISE_AVX=1"}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "rgba(255,255,255,0.06)",
                  color: "#fff",
                  fontSize: 13,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  resize: "vertical",
                }}
              />
            </FocusItem>
          </div>
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: "var(--secondary)",
            border: "1px solid rgba(255,255,255,0.08)",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 14,
          }}
        >
          <DropdownSelect
            focusId="bp-modal-bw-backend"
            label="Backend Gráfico"
            value={backend}
            onValueChange={setBackend}
            options={[
              { value: "d3dmetal", label: "D3DMetal (Recomendado)" },
              { value: "dxmt", label: "DXMT" },
              { value: "dxvk", label: "DXVK" },
              { value: "wined3d", label: "WineD3D" },
            ]}
          />

          <DropdownSelect
            focusId="bp-modal-bw-sync"
            label="Sincronização"
            value={syncMode}
            onValueChange={setSyncMode}
            options={[
              { value: "msync", label: "MSync (Recomendado)" },
              { value: "esync", label: "ESync" },
              { value: "none", label: "Desativado" },
            ]}
          />

          <DropdownSelect
            focusId="bp-modal-bw-framegen"
            label="Frame Gen"
            value={frameGen}
            onValueChange={setFrameGen}
            options={[
              { value: "off", label: "Off" },
              { value: "2x", label: "2x (MetalFX)" },
              { value: "3x", label: "3x (MetalFX)" },
            ]}
          />

          <DropdownSelect
            focusId="bp-modal-bw-translation"
            label="Camada de Tradução"
            value={translation}
            onValueChange={(v) => setTranslation(v as "rosetta" | "fex")}
            options={[
              { value: "rosetta", label: "Rosetta 2" },
              { value: "fex", label: "FEX (x86_64)" },
            ]}
          />

          <DropdownSelect
            focusId="bp-modal-bw-language"
            label="Idioma do Jogo"
            value={language}
            onValueChange={setLanguage}
            options={[
              { value: "default", label: "Padrão" },
              { value: "pt-BR", label: "Português (Brasil)" },
              { value: "en-US", label: "English" },
            ]}
          />
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: "var(--secondary)",
            border: "1px solid rgba(255,255,255,0.08)",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 12,
          }}
        >
          <Checkbox
            focusId="bp-modal-bw-avx"
            label="Rosetta AVX"
            checked={rosettaAvx}
            onChange={setRosettaAvx}
          />
          <Checkbox
            focusId="bp-modal-bw-retina"
            label="Modo Retina (HiDPI)"
            checked={retina}
            onChange={setRetina}
          />
          <Checkbox
            focusId="bp-modal-bw-hud"
            label="Metal Performance HUD"
            checked={metalHud}
            onChange={setMetalHud}
          />
          <Checkbox
            focusId="bp-modal-bw-dlss"
            label="DLSS → MetalFX"
            checked={dlssToMetalFx}
            onChange={setDlssToMetalFx}
          />
          <Checkbox
            focusId="bp-modal-bw-vsync"
            label="Force V-Sync"
            checked={forceVsync}
            onChange={setForceVsync}
          />
          <Checkbox
            focusId="bp-modal-bw-gamemode"
            label="macOS Game Mode"
            checked={gameMode}
            onChange={setGameMode}
          />
        </div>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Button
            focusId="bp-modal-bw-apply"
            variant="primary"
            loading={saving}
            icon={<SlidersHorizontalIcon size={18} />}
            onClick={() => void handleApply()}
          >
            Aplicar no Blood Wine
          </Button>
          <Button
            focusId="bp-modal-bw-reset"
            variant="secondary"
            loading={saving}
            icon={<ArrowsCounterClockwiseIcon size={18} />}
            onClick={() => void handleReset()}
          >
            Restaurar Padrão
          </Button>
        </div>
      </div>
    </VerticalFocusGroup>
  );
}
