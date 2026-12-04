import { useCallback, useEffect, useRef, useState } from "react";
import { GameControllerIcon, KeyIcon, PlusIcon, SpeakerHighIcon, StopIcon, TrashIcon } from "@phosphor-icons/react";
import { Button, Checkbox, HorizontalFocusGroup, Input, SegmentedControl, Typography, VerticalFocusGroup } from "../../../components";
import { useBigPictureToast } from "../../../hooks";
import { SettingsSection } from "../settings-section";
import { maskApiKey, CERBERUS_AI_PRIMARY_FOCUS_ID } from "./cerberus-ai-part-1";
import type { ProviderChoice } from "./cerberus-ai-part-1";

export function CerberusAiSettingsSection({
  className,
}: Readonly<{ className?: string }>) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [globalHotkeyEnabled, setGlobalHotkeyEnabled] = useState(true);
  const [soundwaveAnimationsEnabled, setSoundwaveAnimationsEnabled] = useState(true);
  const [soundwaveMouseAudioEnabled, setSoundwaveMouseAudioEnabled] = useState(true);
  const [soundwaveToastVoiceEnabled, setSoundwaveToastVoiceEnabled] = useState(true);
  const [soundwaveStartWithApp, setSoundwaveStartWithApp] = useState(true);
  const [splashVoiceEnabled, setSplashVoiceEnabled] = useState(true);
  const [hotkeySequence, setHotkeySequence] = useState("CommandOrControl+Alt+C");
  const [isCapturingHotkey, setIsCapturingHotkey] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  const [googleKeys, setGoogleKeys] = useState<string[]>([]);
  const [groqKeys, setGroqKeys] = useState<string[]>([]);
  const [nvidiaKeys, setNvidiaKeys] = useState<string[]>([]);

  const [gamepadHotkey, setGamepadHotkey] = useState("");
  const [isCapturingGamepadHotkey, setIsCapturingGamepadHotkey] =
    useState(false);

  const [newGoogleKey, setNewGoogleKey] = useState("");
  const [newGroqKey, setNewGroqKey] = useState("");
  const [newNvidiaKey, setNewNvidiaKey] = useState("");

  const testAudioRef = useRef<HTMLAudioElement | null>(null);
  const testReqIdRef = useRef(0);
  const hotkeyCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    window.electron
      ?.getAgentConfig?.()
      .then((cfg) => {
        if (!cfg) return;
        const raw = cfg as unknown as Record<string, unknown>;
        if (typeof raw.preferredProvider === "string") {
          setProvider(raw.preferredProvider as ProviderChoice);
        }
        if (typeof raw.voiceEnabled === "boolean") {
          setVoiceEnabled(raw.voiceEnabled);
        }
        if (typeof raw.globalHotkeyEnabled === "boolean") {
          setGlobalHotkeyEnabled(raw.globalHotkeyEnabled);
        }
        if (typeof raw.soundwaveAnimationsEnabled === "boolean") {
          setSoundwaveAnimationsEnabled(raw.soundwaveAnimationsEnabled);
        }
        if (typeof raw.soundwaveMouseAudioEnabled === "boolean") {
          setSoundwaveMouseAudioEnabled(raw.soundwaveMouseAudioEnabled);
        }
        if (typeof raw.soundwaveToastVoiceEnabled === "boolean") {
          setSoundwaveToastVoiceEnabled(raw.soundwaveToastVoiceEnabled);
        }
        if (typeof raw.soundwaveStartWithApp === "boolean") {
          setSoundwaveStartWithApp(raw.soundwaveStartWithApp);
        }
        if (typeof raw.splashVoiceEnabled === "boolean") {
          setSplashVoiceEnabled(raw.splashVoiceEnabled);
        }
        if (typeof raw.hotkeySequence === "string" && raw.hotkeySequence) {
          setHotkeySequence(raw.hotkeySequence);
        }
        if (typeof raw.gamepadHotkey === "string") {
          setGamepadHotkey(raw.gamepadHotkey);
        }
        if (Array.isArray(raw.googleApiKeys)) {
          setGoogleKeys(raw.googleApiKeys.filter((k): k is string => typeof k === "string" && k.length > 0));
        }
        if (Array.isArray(raw.groqApiKeys)) {
          setGroqKeys(raw.groqApiKeys.filter((k): k is string => typeof k === "string" && k.length > 0));
        } else if (typeof raw.groqApiKey === "string" && raw.groqApiKey) {
          setGroqKeys([raw.groqApiKey]);
        }
        if (Array.isArray(raw.nvidiaApiKeys)) {
          setNvidiaKeys(raw.nvidiaApiKeys.filter((k): k is string => typeof k === "string" && k.length > 0));
        }
      })
      .catch(() => {});

    return () => {
      testAudioRef.current?.pause();
      testAudioRef.current = null;
      hotkeyCleanupRef.current?.();
      hotkeyCleanupRef.current = null;
    };
  }, []);

  const saveConfig = useCallback(
    async (patch: Record<string, unknown>, successMsg?: string) => {
      try {
        await window.electron?.updateAgentConfig?.(patch);
        const fullConfig =
          (await window.electron?.getAgentConfig?.().catch(() => null)) ??
          patch;
        globalThis.window.dispatchEvent(
          new CustomEvent("cerberus:agent-config-updated", {
            detail: fullConfig,
          })
        );
        if (successMsg) showSuccessToast(successMsg);
      } catch {
        showErrorToast("Erro ao salvar configuração da Cerberus IA");
      }
    },
    [showErrorToast, showSuccessToast]
  );

  const handleTestVoice = useCallback(async () => {
    if (isTestingVoice) {
      testReqIdRef.current += 1;
      testAudioRef.current?.pause();
      testAudioRef.current = null;
      setIsTestingVoice(false);
      return;
    }

    const reqId = ++testReqIdRef.current;
    setIsTestingVoice(true);
    try {
      const electron = window.electron as unknown as {
        synthesizeSpeech?: (
          text: string,
          opts?: Record<string, unknown>
        ) => Promise<string | null>;
        synthesizeAgentSpeech?: (
          text: string,
          opts?: Record<string, unknown>
        ) => Promise<string | null>;
      };
      const synth = electron.synthesizeSpeech ?? electron.synthesizeAgentSpeech;
      if (!synth) {
        throw new Error("TTS indisponível");
      }
      const dataUrl = await synth(
        "Olá! A voz neural da Cerberus está funcionando perfeitamente no modo Big Picture.",
        { language: "pt-BR", persona: "vivienne_bright", engine: "edge" }
      );
      if (reqId !== testReqIdRef.current) return;
      if (!dataUrl) {
        throw new Error("Áudio vazio");
      }
      const audio = new Audio(dataUrl);
      testAudioRef.current = audio;
      audio.onended = () => {
        if (testAudioRef.current === audio) testAudioRef.current = null;
        setIsTestingVoice(false);
      };
      audio.onerror = () => {
        if (testAudioRef.current === audio) testAudioRef.current = null;
        setIsTestingVoice(false);
      };
      await audio.play();
    } catch {
      setIsTestingVoice(false);
      showErrorToast("Não foi possível reproduzir o teste de voz neural");
    }
  }, [isTestingVoice, showErrorToast]);

  const handleStartCaptureHotkey = useCallback(() => {
    if (isCapturingHotkey) return;
    setIsCapturingHotkey(true);

    let finished = false;
    let padInterval: ReturnType<typeof setInterval> | null = null;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      if (padInterval) clearInterval(padInterval);
      if (hotkeyCleanupRef.current === cleanup) {
        hotkeyCleanupRef.current = null;
      }
      setIsCapturingHotkey(false);
    };
    hotkeyCleanupRef.current = cleanup;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        cleanup();
        return;
      }
      if (["Control", "Meta", "Alt", "Shift"].includes(e.key)) return;
      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.metaKey) parts.push("Cmd");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      parts.push(e.key.length === 1 ? e.key.toUpperCase() : e.key);
      const seq = parts.join("+");
      setHotkeySequence(seq);
      void saveConfig({ hotkeySequence: seq }, `Atalho definido: ${seq}`);
      cleanup();
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
  }, [isCapturingHotkey, saveConfig]);

  const handleStartCaptureGamepadHotkey = useCallback(() => {
    if (isCapturingGamepadHotkey) return;
    setIsCapturingGamepadHotkey(true);

    let finished = false;
    let padInterval: ReturnType<typeof setInterval> | null = null;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (padInterval) clearInterval(padInterval);
      if (hotkeyCleanupRef.current === cleanup) {
        hotkeyCleanupRef.current = null;
      }
      setIsCapturingGamepadHotkey(false);
    };
    hotkeyCleanupRef.current = cleanup;

    const initialPressed = new Set<number>();
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      pad.buttons.forEach((b, i) => {
        if (b?.pressed) initialPressed.add(i);
      });
    }

    padInterval = setInterval(() => {
      const pads = navigator.getGamepads?.() ?? [];
      for (const pad of pads) {
        if (!pad) continue;
        for (let i = 0; i < pad.buttons.length; i++) {
          if (pad.buttons[i]?.pressed) {
            if (initialPressed.has(i)) continue;
            const seq = `Gamepad:Button${i}`;
            setGamepadHotkey(seq);
            void saveConfig(
              { gamepadHotkey: seq },
              `Atalho de Controle definido: ${seq}`
            );
            cleanup();
            return;
          } else {
            initialPressed.delete(i);
          }
        }
      }
    }, 60);

    setTimeout(() => cleanup(), 10000);
  }, [isCapturingGamepadHotkey, saveConfig]);

  const addKey = useCallback(
    async (target: "google" | "groq" | "nvidia", rawValue: string) => {
      const k = rawValue.trim();
      if (!k) return;
      if (target === "google") {
        if (googleKeys.includes(k)) return;
        const next = [...googleKeys, k];
        setGoogleKeys(next);
        setNewGoogleKey("");
        await saveConfig({ googleApiKeys: next }, "Chave Gemini adicionada");
      } else if (target === "groq") {
        if (groqKeys.includes(k)) return;
        const next = [...groqKeys, k];
        setGroqKeys(next);
        setNewGroqKey("");
        await saveConfig(
          { groqApiKeys: next, groqApiKey: next[0] },
          "Chave Groq adicionada"
        );
      } else {
        if (nvidiaKeys.includes(k)) return;
        const next = [...nvidiaKeys, k];
        setNvidiaKeys(next);
        setNewNvidiaKey("");
        await saveConfig({ nvidiaApiKeys: next }, "Chave NVIDIA adicionada");
      }
    },
    [googleKeys, groqKeys, nvidiaKeys, saveConfig]
  );

  const removeKey = useCallback(
    async (target: "google" | "groq" | "nvidia", idx: number) => {
      if (target === "google") {
        const next = googleKeys.filter((_, i) => i !== idx);
        setGoogleKeys(next);
        await saveConfig({ googleApiKeys: next }, "Chave Gemini removida");
      } else if (target === "groq") {
        const next = groqKeys.filter((_, i) => i !== idx);
        setGroqKeys(next);
        await saveConfig(
          { groqApiKeys: next, groqApiKey: next[0] ?? "" },
          "Chave Groq removida"
        );
      } else {
        const next = nvidiaKeys.filter((_, i) => i !== idx);
        setNvidiaKeys(next);
        await saveConfig({ nvidiaApiKeys: next }, "Chave NVIDIA removida");
      }
    },
    [googleKeys, groqKeys, nvidiaKeys, saveConfig]
  );

  const renderKeyProvider = (
    id: "google" | "groq" | "nvidia",
    label: string,
    placeholder: string,
    keys: string[],
    value: string,
    setValue: (v: string) => void
  ) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 16,
        borderRadius: 10,
        background: "var(--surface)",
        border: "1px solid var(--secondary-border)",
      }}
    >
      <Typography variant="h5">
        {label} ({keys.length} {keys.length === 1 ? "chave" : "chaves"})
      </Typography>

      {keys.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {keys.map((k, idx) => (
            <div
              key={`${id}-${idx}`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 12px",
                borderRadius: 8,
                background: "var(--secondary)",
              }}
            >
              <Typography>{maskApiKey(k)}</Typography>
              <Button
                focusId={`settings-cerberus-remove-${id}-${idx}`}
                variant="danger"
                size="small"
                icon={<TrashIcon size={14} />}
                onClick={() => void removeKey(id, idx)}
              >
                Remover
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <Typography color="secondary">Nenhuma chave cadastrada.</Typography>
      )}

      <HorizontalFocusGroup regionId={`settings-cerberus-${id}-add-row`}>
        <Input
          focusId={`settings-cerberus-${id}-input`}
          placeholder={placeholder}
          iconLeft={<KeyIcon size={16} />}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button
          focusId={`settings-cerberus-${id}-add-btn`}
          variant="primary"
          size="small"
          icon={<PlusIcon size={16} />}
          disabled={!value.trim()}
          onClick={() => void addKey(id, value)}
        >
          Adicionar Chave
        </Button>
      </HorizontalFocusGroup>
    </div>
  );

  return (
    <VerticalFocusGroup
      regionId="settings-cerberus-ai-section"
      className={className}
    >
      <SettingsSection
        title="Provedor de Inteligência Artificial"
        description="Escolha qual provedor a Cerberus deve priorizar nas respostas do chat e voz."
      >
        <SegmentedControl<ProviderChoice>
          focusId={CERBERUS_AI_PRIMARY_FOCUS_ID}
          value={provider}
          onValueChange={(next) => {
            setProvider(next);
            void saveConfig({ preferredProvider: next }, "Provedor atualizado");
          }}
          options={[
            { value: "auto", label: "Automático" },
            { value: "groq", label: "Groq" },
            { value: "google", label: "Gemini" },
            { value: "nvidia", label: "NVIDIA" },
          ]}
        />
      </SettingsSection>

      <SettingsSection
        title="Ativação por Voz & Atalhos (Gamepad e Teclado)"
        description="Configure respostas faladas (TTS) e capture um botão do Gamepad ou combinação de Teclado para chamar a Cerberus."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Checkbox
            focusId="settings-cerberus-voice-enabled"
            block
            label="Respostas por voz (TTS)"
            secondaryText="A Cerberus lê automaticamente as respostas em voz alta."
            checked={voiceEnabled}
            onChange={(checked) => {
              setVoiceEnabled(checked);
              void saveConfig(
                { voiceEnabled: checked },
                checked ? "Voz da Cerberus ativada" : "Voz silenciada"
              );
            }}
          />

          <Checkbox
            focusId="settings-cerberus-hotkey-enabled"
            block
            label="Atalho global da Cerberus"
            secondaryText="Invoca a assistente de voz/chat mesmo durante jogos."
            checked={globalHotkeyEnabled}
            onChange={(checked) => {
              setGlobalHotkeyEnabled(checked);
              void saveConfig({ globalHotkeyEnabled: checked });
            }}
          />

          <HorizontalFocusGroup regionId="settings-cerberus-voice-hotkey-actions">
            <Button
              focusId="settings-cerberus-test-voice"
              variant="secondary"
              size="small"
              icon={
                isTestingVoice ? (
                  <StopIcon size={16} weight="fill" />
                ) : (
                  <SpeakerHighIcon size={16} />
                )
              }
              onClick={() => void handleTestVoice()}
            >
              {isTestingVoice ? "Parar Teste de Voz" : "Testar Voz Neural"}
            </Button>

            <Button
              focusId="settings-cerberus-capture-hotkey"
              variant="primary"
              size="small"
              onClick={handleStartCaptureHotkey}
            >
              {isCapturingHotkey
                ? "Pressione uma tecla..."
                : `Teclado: ${hotkeySequence}`}
            </Button>

            <Button
              focusId="settings-cerberus-capture-gamepad-hotkey"
              variant="primary"
              size="small"
              icon={<GameControllerIcon size={16} />}
              onClick={handleStartCaptureGamepadHotkey}
            >
              {isCapturingGamepadHotkey
                ? "Pressione um botão do controle..."
                : `Controle: ${gamepadHotkey || "Definir"}`}
            </Button>

            <Button
              focusId="settings-cerberus-reset-hotkey"
              variant="secondary"
              size="small"
              onClick={() => {
                setHotkeySequence("CommandOrControl+Alt+C");
                setGamepadHotkey("");
                void saveConfig(
                  { hotkeySequence: "CommandOrControl+Alt+C", gamepadHotkey: "" },
                  "Atalhos restaurados para padrão"
                );
              }}
            >
              Padrão
            </Button>
          </HorizontalFocusGroup>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Cerberus Soundwave"
        description="Personalize animações reativas, interações por voz/som, inicialização automática e voz na tela de splash."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Checkbox
            focusId="settings-cerberus-soundwave-animations"
            block
            label="Animações da Cerberus"
            secondaryText="Ativa animações reativas da bolha (reações de carinho/cutucada e partículas), mantendo respiração sutil e ondas de voz."
            checked={soundwaveAnimationsEnabled}
            onChange={(checked) => {
              setSoundwaveAnimationsEnabled(checked);
              void saveConfig(
                { soundwaveAnimationsEnabled: checked },
                checked
                  ? "Animações da Cerberus ativadas"
                  : "Animações reativas da Cerberus desativadas"
              );
            }}
          />

          <Checkbox
            focusId="settings-cerberus-soundwave-mouse-audio"
            block
            label="Sons e voz de interação com o mouse"
            secondaryText="Reproduz falas e efeitos sonoros ao clicar, arrastar ou fazer carinho na bolha com o mouse."
            checked={soundwaveMouseAudioEnabled}
            onChange={(checked) => {
              setSoundwaveMouseAudioEnabled(checked);
              void saveConfig(
                { soundwaveMouseAudioEnabled: checked },
                checked
                  ? "Sons de interação com o mouse ativados"
                  : "Sons de interação com o mouse silenciados"
              );
            }}
          />

          <Checkbox
            focusId="settings-cerberus-soundwave-toast-voice"
            block
            label="Voz de alerta de notificação/toast recebida"
            secondaryText="Reproduz alerta de voz da Cerberus ao receber notificações ou toasts no launcher."
            checked={soundwaveToastVoiceEnabled}
            onChange={(checked) => {
              setSoundwaveToastVoiceEnabled(checked);
              void saveConfig(
                { soundwaveToastVoiceEnabled: checked },
                checked
                  ? "Voz de alerta de notificações ativada"
                  : "Voz de alerta de notificações silenciada"
              );
            }}
          />

          <Checkbox
            focusId="settings-cerberus-soundwave-start-with-app"
            block
            label="Iniciar Cerberus Soundwave com o app"
            secondaryText="Abre a bolha flutuante automaticamente ao iniciar o Cerberus Launcher."
            checked={soundwaveStartWithApp}
            onChange={(checked) => {
              setSoundwaveStartWithApp(checked);
              void saveConfig(
                { soundwaveStartWithApp: checked },
                checked
                  ? "Soundwave iniciará com o app"
                  : "Soundwave não iniciará automaticamente com o app"
              );
            }}
          />

          <Checkbox
            focusId="settings-cerberus-splash-voice"
            block
            label="Voz na tela de Splash"
            secondaryText="Reproduz a saudação por voz da Cerberus durante a tela de abertura do launcher."
            checked={splashVoiceEnabled}
            onChange={(checked) => {
              setSplashVoiceEnabled(checked);
              void saveConfig(
                { splashVoiceEnabled: checked },
                checked
                  ? "Voz na tela de Splash ativada"
                  : "Voz na tela de Splash desativada"
              );
            }}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Chaves de API dos Provedores"
        description="Todas as chaves do modo Clássico são sincronizadas aqui. Adicione múltiplas chaves para rotação automática."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {renderKeyProvider(
            "google",
            "Google Gemini",
            "Cole uma nova chave Gemini (AIza...)",
            googleKeys,
            newGoogleKey,
            setNewGoogleKey
          )}
          {renderKeyProvider(
            "groq",
            "Groq",
            "Cole uma nova chave Groq (gsk_...)",
            groqKeys,
            newGroqKey,
            setNewGroqKey
          )}
          {renderKeyProvider(
            "nvidia",
            "NVIDIA NIM",
            "Cole uma nova chave NVIDIA (nvapi-...)",
            nvidiaKeys,
            newNvidiaKey,
            setNewNvidiaKey
          )}
        </div>
      </SettingsSection>
    </VerticalFocusGroup>
  );
}
