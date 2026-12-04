import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Copy, Gamepad2, Keyboard, Mouse, Plus, RefreshCw, Repeat, Trash2, Vibrate, Zap } from "lucide-react";
import cn from "classnames";
import type { BluetoothDiagnosticsResult, ControllerProfile, ControllersState, SwitchButton } from "@types";
import { Button, CheckboxField, Modal, SelectField, TextField } from "@renderer/components";
import { useToast } from "@renderer/hooks";
import { getNormalizedGamepads } from "@shared";
import { ControllerVisualDiagram } from "../controller-visual-diagram";
import { ControllerExtraButtons } from "../controller-extra-buttons";
import "../controllers.scss";
import { STANDARD_GAMEPAD_INDEX_TO_ELEMENT, GRADUAL_MAPPING_ORDER, CODE_TO_MAC_KEYCODE, MOUSE_BUTTON_TO_CODE, MOUSE_CODE_TO_LABEL, GAMEPAD_ELEMENT_LABELS, DEFAULT_FACTORY_GAMEPAD_BINDINGS, MAC_KEYCODE_TO_LABEL, SWITCH_BUTTONS, PLAYER_COLORS } from "./controllers-part-1";

export default function Controllers() {
  const { showSuccessToast, showErrorToast } = useToast();
  const [state, setState] = useState<ControllersState | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [deviceTab, setDeviceTab] = useState<"gamepad" | "keyboard">("gamepad");
  const [mouseTab, setMouseTab] = useState<"switch1" | "switch2">("switch1");

  const [listeningGamepadFor, setListeningGamepadFor] =
    useState<SwitchButton | null>(null);
  const [gradualMappingActive, setGradualMappingActive] = useState(false);
  const prevPressedRef = useRef<Set<string>>(new Set());
  const [listeningKeyboardFor, setListeningKeyboardFor] = useState<
    SwitchButton | "move_up" | "move_down" | "move_left" | "move_right" | null
  >(null);

  const [connectedGamepadName, setConnectedGamepadName] = useState<
    string | null
  >(null);
  const [connectedPads, setConnectedPads] = useState<
    Array<{ index: number; id: string }>
  >([]);
  const [pressedElements, setPressedElements] = useState<Set<string>>(
    new Set()
  );
  const [stickAxes, setStickAxes] = useState({ lx: 0, ly: 0, rx: 0, ry: 0 });

  const [showNewProfileModal, setShowNewProfileModal] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");

  const [bluetoothDiag, setBluetoothDiag] =
    useState<BluetoothDiagnosticsResult | null>(null);
  const [isResettingDaemon, setIsResettingDaemon] = useState(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (listeningGamepadFor) {
      document.body.setAttribute("data-gamepad-listening", "true");
    } else {
      document.body.removeAttribute("data-gamepad-listening");
    }
    return () => {
      document.body.removeAttribute("data-gamepad-listening");
    };
  }, [listeningGamepadFor]);

  useEffect(() => {
    window.electron
      .controllersGetState()
      .then((res) => setState(res))
      .catch(() => {});

    window.electron
      .controllersGetBluetoothDiagnostics?.()
      .then((diag) => setBluetoothDiag(diag))
      .catch(() => {});
  }, []);

  const activeProfile: ControllerProfile | null = useMemo(() => {
    if (!state || state.profiles.length === 0) return null;
    const slotProfileId =
      state.playerProfileIds[String(selectedSlot)] || state.activeProfileId;
    return (
      state.profiles.find((p) => p.id === slotProfileId) || state.profiles[0]
    );
  }, [state, selectedSlot]);

  const persistProfile = useCallback(
    async (nextProfile: ControllerProfile, syncKeyboard = false) => {
      const updated = await window.electron.controllersSaveProfile(
        nextProfile,
        syncKeyboard
      );
      setState(updated);
    },
    []
  );

  const cleanGamepadName = useCallback((rawId: string) => {
    return (
      rawId
        .replace(/\s*\([^)]*(?:Vendor|Product|STANDARD GAMEPAD)[^)]*\)/gi, "")
        .replace(/\s*[-–|]?\s*Vendor:\s*[0-9a-f]+\s*Product:\s*[0-9a-f]+/gi, "")
        .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, "")
        .replace(/\s+/g, " ")
        .trim() || rawId
    );
  }, []);

  // Live Gamepad polling & multi-controller detection
  useEffect(() => {
    const updateGamepadsList = () => {
      const pads = getNormalizedGamepads();
      const valid: Array<{ index: number; id: string }> = [];
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) {
          valid.push({ index: p.index, id: p.id });
        }
      }
      setConnectedPads(valid);
    };

    window.addEventListener("gamepadconnected", updateGamepadsList);
    window.addEventListener("gamepaddisconnected", updateGamepadsList);
    updateGamepadsList();

    const poll = () => {
      const pads = getNormalizedGamepads();
      const valid: Array<{ index: number; id: string }> = [];
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) {
          valid.push({ index: p.index, id: p.id });
        }
      }
      setConnectedPads(valid);

      const targetPad =
        (valid[selectedSlot] ? pads[valid[selectedSlot].index] : null) ||
        (valid[0] ? pads[valid[0].index] : null);

      if (targetPad) {
        setConnectedGamepadName(cleanGamepadName(targetPad.id));

        const pressed = new Set<string>();
        targetPad.buttons.forEach((btn, idx) => {
          if (btn.pressed || btn.value > 0.5) {
            const elem = STANDARD_GAMEPAD_INDEX_TO_ELEMENT[idx] || `button_${idx}`;
            if (elem) pressed.add(elem);
          }
        });
        setPressedElements(pressed);
        setStickAxes({
          lx: targetPad.axes[0] || 0,
          ly: targetPad.axes[1] || 0,
          rx: targetPad.axes[2] || 0,
          ry: targetPad.axes[3] || 0,
        });

        const newlyPressed = Array.from(pressed).filter(
          (elem) => !prevPressedRef.current.has(elem)
        );
        prevPressedRef.current = new Set(pressed);

        if (listeningGamepadFor && activeProfile && newlyPressed.length > 0) {
          const firstElem = newlyPressed[0];
          const nextBindings = { ...activeProfile.gamepadBindings };
          const displacedTarget = nextBindings[firstElem];
          const previousOwner = Object.entries(nextBindings).find(
            ([k, v]) => v === listeningGamepadFor && k !== firstElem
          )?.[0];
          nextBindings[firstElem] = listeningGamepadFor;
          if (previousOwner && displacedTarget && displacedTarget !== listeningGamepadFor) {
            nextBindings[previousOwner] = displacedTarget;
          } else if (previousOwner) {
            delete nextBindings[previousOwner];
          }

          const currentGradualIdx = GRADUAL_MAPPING_ORDER.indexOf(listeningGamepadFor);
          if (gradualMappingActive && currentGradualIdx >= 0) {
            const nextIdx = currentGradualIdx + 1;
            if (nextIdx < GRADUAL_MAPPING_ORDER.length) {
              setListeningGamepadFor(GRADUAL_MAPPING_ORDER[nextIdx]);
            } else {
              setGradualMappingActive(false);
              setListeningGamepadFor(null);
            }
          } else {
            setListeningGamepadFor(null);
          }

          void persistProfile({
            ...activeProfile,
            gamepadBindings: nextBindings,
          });
        }
      } else {
        setConnectedGamepadName(null);
        setPressedElements(new Set());
        setStickAxes({ lx: 0, ly: 0, rx: 0, ry: 0 });
      }
      rafRef.current = requestAnimationFrame(poll);
    };
    rafRef.current = requestAnimationFrame(poll);
    return () => {
      window.removeEventListener("gamepadconnected", updateGamepadsList);
      window.removeEventListener("gamepaddisconnected", updateGamepadsList);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [listeningGamepadFor, gradualMappingActive, activeProfile, persistProfile, selectedSlot, cleanGamepadName]);

  // Keyboard & Mouse rebind capture
  useEffect(() => {
    if (!listeningKeyboardFor || !activeProfile) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const macCode = CODE_TO_MAC_KEYCODE[e.code];
      if (macCode === undefined) {
        setListeningKeyboardFor(null);
        return;
      }

      if (listeningKeyboardFor.startsWith("move_")) {
        const dir = listeningKeyboardFor.replace("move_", "") as
          | "up"
          | "down"
          | "left"
          | "right";
        const nextProfile: ControllerProfile = {
          ...activeProfile,
          keyboardMovement: {
            ...activeProfile.keyboardMovement,
            [dir]: macCode,
          },
        };
        setListeningKeyboardFor(null);
        void persistProfile(nextProfile, true);
        return;
      }

      const nextKb = { ...activeProfile.keyboardBindings };
      nextKb[String(macCode)] = listeningKeyboardFor as SwitchButton;
      setListeningKeyboardFor(null);
      void persistProfile({ ...activeProfile, keyboardBindings: nextKb }, true);
    };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const mouseCode = MOUSE_BUTTON_TO_CODE[e.button];
      if (mouseCode === undefined) {
        setListeningKeyboardFor(null);
        return;
      }

      if (listeningKeyboardFor.startsWith("move_")) {
        setListeningKeyboardFor(null);
        return;
      }

      const nextKb = { ...activeProfile.keyboardBindings };
      nextKb[String(mouseCode)] = listeningKeyboardFor as SwitchButton;
      setListeningKeyboardFor(null);
      void persistProfile({ ...activeProfile, keyboardBindings: nextKb }, true);
      showSuccessToast(
        `Botão "${MOUSE_CODE_TO_LABEL[mouseCode]}" atribuído a "${listeningKeyboardFor}".`
      );
    };

    const onContextMenu = (e: MouseEvent) => {
      if (listeningKeyboardFor) {
        e.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [listeningKeyboardFor, activeProfile, persistProfile, showSuccessToast]);

  const handleSelectProfile = async (profileId: string) => {
    const next = await window.electron.controllersSetPlayerProfile(
      selectedSlot,
      profileId
    );
    setState(next);
  };

  const handleCreateProfile = async () => {
    if (!newProfileName.trim()) return;
    const { state: next, created } =
      await window.electron.controllersCreateProfile(
        newProfileName.trim(),
        activeProfile?.id
      );
    await window.electron.controllersSetPlayerProfile(selectedSlot, created.id);
    const refreshed = await window.electron.controllersGetState();
    setState(refreshed || next);
    setNewProfileName("");
    setShowNewProfileModal(false);
    showSuccessToast(`Perfil "${created.name}" criado.`);
  };

  const handleDuplicate = async () => {
    if (!activeProfile) return;
    const { created } = await window.electron.controllersDuplicateProfile(
      activeProfile.id
    );
    const next = await window.electron.controllersSetPlayerProfile(
      selectedSlot,
      created.id
    );
    setState(next);
    showSuccessToast(`Perfil duplicado como "${created.name}".`);
  };

  const handleDelete = async () => {
    if (!activeProfile || activeProfile.isDefault) return;
    const next = await window.electron.controllersDeleteProfile(
      activeProfile.id
    );
    setState(next);
    showSuccessToast("Perfil excluído.");
  };

  const handleSwapFaceButtons = async () => {
    if (!activeProfile) return;
    const gp = { ...activeProfile.gamepadBindings };
    const oldA = gp.buttonB;
    const oldB = gp.buttonA;
    const oldX = gp.buttonY;
    const oldY = gp.buttonX;
    gp.buttonB = oldB;
    gp.buttonA = oldA;
    gp.buttonY = oldY;
    gp.buttonX = oldX;
    await persistProfile({ ...activeProfile, gamepadBindings: gp });
    showSuccessToast("Botões de face alternados (Nintendo ↔ Xbox/PC).");
  };

  const handleAssignPhysicalBinding = async (
    physicalElement: string,
    nextSwitchButton: SwitchButton
  ) => {
    if (!activeProfile) return;
    const nextBindings = {
      ...activeProfile.gamepadBindings,
      [physicalElement]: nextSwitchButton,
    };
    await persistProfile({
      ...activeProfile,
      gamepadBindings: nextBindings,
    });
    showSuccessToast(
      `Botão "${GAMEPAD_ELEMENT_LABELS[physicalElement] || physicalElement}" mapeado para "${nextSwitchButton}".`
    );
  };

  const handleResetGamepadDefaults = async () => {
    if (!activeProfile) return;
    await persistProfile({
      ...activeProfile,
      gamepadBindings: { ...DEFAULT_FACTORY_GAMEPAD_BINDINGS },
      analogDeadzone: 0.12,
    });
    showSuccessToast("Mapeamento e deadzone restaurados para o padrão.");
  };

  const handleTestRumble = async () => {
    if (!activeProfile) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads.find((p) => p && p.connected) as
      | (Gamepad & {
          vibrationActuator?: {
            playEffect?: (
              type: string,
              params: Record<string, number>
            ) => Promise<void>;
          };
        })
      | undefined;

    if (pad?.vibrationActuator?.playEffect) {
      const strength = Math.min(1, Math.max(0.1, activeProfile.rumbleStrength));
      try {
        await pad.vibrationActuator.playEffect("dual-rumble", {
          duration: 350,
          strongMagnitude: strength,
          weakMagnitude: strength * 0.7,
        });
        return;
      } catch {
        // fallback toast
      }
    }
    showErrorToast(
      "Conecte um controle compatível com vibração para testar o rumble."
    );
  };

  const getPhysicalForSwitch = (btn: SwitchButton): string => {
    if (!activeProfile) return "—";
    const found = Object.entries(activeProfile.gamepadBindings).find(
      ([, v]) => v === btn
    );
    return found ? GAMEPAD_ELEMENT_LABELS[found[0]] || found[0] : "Não mapeado";
  };

  const getKeyForSwitch = (btn: SwitchButton): string => {
    if (!activeProfile) return "—";
    const found = Object.entries(activeProfile.keyboardBindings).find(
      ([, v]) => v === btn
    );
    if (!found) return "—";
    const num = Number.parseInt(found[0], 10);
    return MOUSE_CODE_TO_LABEL[num] || MAC_KEYCODE_TO_LABEL[num] || `Key #${num}`;
  };

  const keyboardLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const { btn } of SWITCH_BUTTONS) {
      labels[btn] = getKeyForSwitch(btn);
    }
    if (activeProfile?.keyboardMovement) {
      labels["move_up"] =
        MAC_KEYCODE_TO_LABEL[activeProfile.keyboardMovement.up] ||
        `#${activeProfile.keyboardMovement.up}`;
      labels["move_down"] =
        MAC_KEYCODE_TO_LABEL[activeProfile.keyboardMovement.down] ||
        `#${activeProfile.keyboardMovement.down}`;
      labels["move_left"] =
        MAC_KEYCODE_TO_LABEL[activeProfile.keyboardMovement.left] ||
        `#${activeProfile.keyboardMovement.left}`;
      labels["move_right"] =
        MAC_KEYCODE_TO_LABEL[activeProfile.keyboardMovement.right] ||
        `#${activeProfile.keyboardMovement.right}`;
    }
    return labels;
  }, [activeProfile]);

  const handleResetBluetoothDaemon = async () => {
    setIsResettingDaemon(true);
    try {
      const res = await window.electron.controllersResetBluetoothDaemon();
      if (res.success) {
        showSuccessToast(res.message);
        const refreshed =
          await window.electron.controllersGetBluetoothDiagnostics();
        setBluetoothDiag(refreshed);
      } else {
        showErrorToast(res.message);
      }
    } catch (err) {
      showErrorToast(String(err));
    } finally {
      setIsResettingDaemon(false);
    }
  };

  if (!state || !activeProfile) {
    return (
      <section className="controllers-page">
        <p>Carregando perfis de controle...</p>
      </section>
    );
  }

  return (
    <section className="controllers-page">
      <header className="controllers-page__header">
        <div className="controllers-page__title">
          <Gamepad2 size={20} />
          <div>
            <h2>Controles & Teclados</h2>
            <span>
              Perfis unificados para Switch 1, Switch 2 e Windows via Blood Wine —
              Suporte P1 até P8 (Teste livre de botões; segure B por 1,2s para voltar)
            </span>
          </div>
        </div>

        <div className="controllers-page__status">
          {connectedPads.length > 0 ? (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              {connectedPads.map((cp, idx) => (
                <div key={cp.index} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    className="controllers-page__dot controllers-page__dot--online"
                    style={{ backgroundColor: PLAYER_COLORS[idx % PLAYER_COLORS.length] }}
                  />
                  <span style={{ fontSize: 13, fontWeight: 500 }}>
                    <strong>P{idx + 1}:</strong> {cleanGamepadName(cp.id)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span className="controllers-page__dot" />
              <span>Nenhum controle físico conectado</span>
            </div>
          )}
        </div>
      </header>

      {/* Player Slots P1..P8 */}
      <div className="controllers-page__card">
        <div className="controllers-page__players-row">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 240 }}>
            <span
              className="controllers-page__player-led"
              style={{
                backgroundColor: PLAYER_COLORS[selectedSlot],
                width: 14,
                height: 14,
                borderRadius: "50%",
                display: "inline-block",
                boxShadow: `0 0 10px ${PLAYER_COLORS[selectedSlot]}`,
                flexShrink: 0,
              }}
            />
            <div style={{ flex: 1 }}>
              <SelectField
                theme="dark"
                value={String(selectedSlot)}
                onChange={(e) => setSelectedSlot(Number(e.target.value))}
                options={[0, 1, 2, 3, 4, 5, 6, 7].map((slot) => {
                  const assignedId = state.playerProfileIds[String(slot)];
                  const assignedName = state.profiles.find(
                    (p) => p.id === assignedId
                  )?.name;
                  return {
                    key: String(slot),
                    value: String(slot),
                    label: `Player ${slot + 1}${assignedName ? ` (${assignedName})` : ""}`,
                  };
                })}
              />
            </div>
          </div>

          <div className="controllers-page__profile-controls">
            <SelectField
              theme="dark"
              value={activeProfile.id}
              onChange={(e) => handleSelectProfile(e.target.value)}
              options={state.profiles.map((p) => ({
                key: p.id,
                value: p.id,
                label: p.name,
              }))}
            />
            <Button
              theme="outline"
              size="small"
              onClick={() => setShowNewProfileModal(true)}
            >
              <Plus size={14} /> Novo
            </Button>
            <Button theme="outline" size="small" onClick={handleDuplicate}>
              <Copy size={14} /> Duplicar
            </Button>
            <Button
              theme="outline"
              size="small"
              onClick={handleSwapFaceButtons}
              title="Inverter layout Nintendo (A/B, X/Y) <-> Xbox/PC"
            >
              <Repeat size={14} /> Inverter Face
            </Button>
            {!activeProfile.isDefault && (
              <Button theme="danger" size="small" onClick={handleDelete}>
                <Trash2 size={14} />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Mode Switcher: Gamepad vs Keyboard & Mouse */}
      <div className="controllers-page__mode-tabs">
        <button
          type="button"
          className={cn("controllers-page__mode-tab", {
            "controllers-page__mode-tab--active": deviceTab === "gamepad",
          })}
          onClick={() => setDeviceTab("gamepad")}
        >
          <Gamepad2 size={15} /> Controle (Gamepad)
        </button>
        <button
          type="button"
          className={cn("controllers-page__mode-tab", {
            "controllers-page__mode-tab--active": deviceTab === "keyboard",
          })}
          onClick={() => setDeviceTab("keyboard")}
        >
          <Keyboard size={15} /> Teclado & Mouse (Switch 1 / 2)
        </button>
      </div>

      {deviceTab === "gamepad" ? (
        <>
          <ControllerVisualDiagram
            connectedGamepadName={connectedGamepadName}
            gamepadBindings={activeProfile.gamepadBindings}
            analogDeadzone={activeProfile.analogDeadzone}
            pressedElements={pressedElements}
            stickAxes={stickAxes}
            listeningFor={listeningGamepadFor}
            onStartListening={(target) => {
              if (
                target === null ||
                (typeof target === "string" && !target.startsWith("move_"))
              ) {
                setGradualMappingActive(false);
                setListeningGamepadFor(target as SwitchButton | null);
              }
            }}
            onAssignPhysicalBinding={(phys, btn) =>
              void handleAssignPhysicalBinding(phys, btn)
            }
            onSwapFaceButtons={() => void handleSwapFaceButtons()}
            onResetDefaults={() => void handleResetGamepadDefaults()}
          />

          <div className="controllers-page__card">
            <div className="controllers-page__card-header">
              <div>
                <h3>
                  Mapeamento de Botões — P{selectedSlot + 1} ({activeProfile.name}
                  )
                </h3>
                <small>
                  {gradualMappingActive && listeningGamepadFor
                    ? `Mapeamento gradual ativo: pressione o botão para "${listeningGamepadFor}" (LT/L2 → R3).`
                    : "Clique em qualquer botão abaixo ou inicie o mapeamento gradual (LT/L2 até R3)."}
                </small>
              </div>
              <Button
                theme={gradualMappingActive ? "danger" : "primary"}
                onClick={() => {
                  if (gradualMappingActive) {
                    setGradualMappingActive(false);
                    setListeningGamepadFor(null);
                  } else {
                    setGradualMappingActive(true);
                    setListeningGamepadFor(GRADUAL_MAPPING_ORDER[0]);
                  }
                }}
              >
                {gradualMappingActive
                  ? "Cancelar Mapeamento Gradual"
                  : "Mapeamento Gradual (LT/L2 → R3)"}
              </Button>
            </div>

            <div className="controllers-page__bindings-grid">
              {SWITCH_BUTTONS.map(({ btn, label }) => {
                const isListening = listeningGamepadFor === btn;
                const mappedPhys = Object.entries(
                  activeProfile.gamepadBindings
                ).find(([, v]) => v === btn)?.[0];
                const isPressed = Boolean(
                  mappedPhys && pressedElements.has(mappedPhys)
                );

                return (
                  <button
                    key={btn}
                    type="button"
                    className={cn("controllers-page__binding-pill", {
                      "controllers-page__binding-pill--listening": isListening,
                      "controllers-page__binding-pill--pressed": isPressed,
                    })}
                    onClick={() =>
                      setListeningGamepadFor(isListening ? null : btn)
                    }
                  >
                    <span className="controllers-page__binding-target">
                      {label}
                    </span>
                    <span className="controllers-page__binding-value">
                      {isListening
                        ? "Pressione um botão..."
                        : getPhysicalForSwitch(btn)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="controllers-page__two-col">
            {/* Analog Deadzone Calibration */}
            <div className="controllers-page__card">
              <div className="controllers-page__card-header">
                <h3>Calibração e Deadzone dos Analógicos</h3>
                <span className="controllers-page__mono">
                  {Math.round(activeProfile.analogDeadzone * 100)}%
                </span>
              </div>

              <div className="controllers-page__sticks">
                {[
                  {
                    label: "Analógico Esq (L)",
                    x: stickAxes.lx,
                    y: stickAxes.ly,
                  },
                  {
                    label: "Analógico Dir (R)",
                    x: stickAxes.rx,
                    y: stickAxes.ry,
                  },
                ].map((stick) => (
                  <div
                    key={stick.label}
                    className="controllers-page__stick-box"
                  >
                    <div className="controllers-page__stick-circle">
                      <div
                        className="controllers-page__stick-deadzone"
                        style={{
                          width: `${activeProfile.analogDeadzone * 100}%`,
                          height: `${activeProfile.analogDeadzone * 100}%`,
                        }}
                      />
                      <div
                        className="controllers-page__stick-dot"
                        style={{
                          transform: `translate(${stick.x * 36}px, ${stick.y * 36}px)`,
                        }}
                      />
                    </div>
                    <small>{stick.label}</small>
                  </div>
                ))}
              </div>

              <input
                type="range"
                min={0.02}
                max={0.45}
                step={0.01}
                value={activeProfile.analogDeadzone}
                onChange={(e) =>
                  void persistProfile({
                    ...activeProfile,
                    analogDeadzone: Number.parseFloat(e.target.value),
                  })
                }
              />
            </div>

            {/* Haptics & Vibration */}
            <div className="controllers-page__card">
              <div className="controllers-page__card-header">
                <h3>
                  <Vibrate size={15} /> Vibração & Haptics (Rumble)
                </h3>
                <Button
                  theme="outline"
                  size="small"
                  onClick={handleTestRumble}
                  disabled={!activeProfile.enableRumble}
                >
                  Testar Vibração
                </Button>
              </div>

              <CheckboxField
                label="Ativar vibração (HD Rumble)"
                checked={activeProfile.enableRumble}
                onChange={() =>
                  void persistProfile({
                    ...activeProfile,
                    enableRumble: !activeProfile.enableRumble,
                  })
                }
              />

              {activeProfile.enableRumble && (
                <>
                  <div className="controllers-page__slider-row">
                    <span>Intensidade da Vibração</span>
                    <strong>
                      {Math.round(activeProfile.rumbleStrength * 100)}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={2.0}
                    step={0.05}
                    value={activeProfile.rumbleStrength}
                    onChange={(e) =>
                      void persistProfile({
                        ...activeProfile,
                        rumbleStrength: Number.parseFloat(e.target.value),
                      })
                    }
                  />

                  <CheckboxField
                    label="Compensação de Inércia (Floor Boost para motores leves)"
                    checked={activeProfile.rumbleFloorBoost}
                    onChange={() =>
                      void persistProfile({
                        ...activeProfile,
                        rumbleFloorBoost: !activeProfile.rumbleFloorBoost,
                      })
                    }
                  />
                </>
              )}
            </div>
          </div>

          <ControllerExtraButtons
            activeProfile={activeProfile}
            pressedElements={pressedElements}
            onPersist={persistProfile}
          />

          {/* macOS Bluetooth & 8BitDo Low-Latency Optimization Card */}
          <div className="controllers-page__card controllers-page__card--latency">
            <div className="controllers-page__card-header">
              <h3>
                <Zap size={16} color="#eab308" /> Otimização de Latência & Bluetooth (macOS)
              </h3>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Button
                  theme="outline"
                  size="small"
                  onClick={handleResetBluetoothDaemon}
                  disabled={isResettingDaemon}
                  title="Reinicia o serviço gamecontrollerd do macOS para esvaziar buffers de pacotes travados"
                >
                  <RefreshCw
                    size={13}
                    className={cn({ "controllers-page__spin": isResettingDaemon })}
                  />
                  {isResettingDaemon ? "Limpando buffer..." : "Limpar Buffer Bluetooth"}
                </Button>
              </div>
            </div>

            {/* Warning if AirPods / Audio Bluetooth connected */}
            {bluetoothDiag?.hasAirPodsOrAudioConnected && (
              <div className="controllers-page__audio-conflict-alert">
                <AlertTriangle size={18} color="#f59e0b" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, fontSize: 13, lineHeight: 1.4 }}>
                  <strong>
                    Atenção: Dispositivo de áudio Bluetooth ativo ({bluetoothDiag.connectedAudioDevices.join(", ")}).
                  </strong>
                  <p style={{ margin: "4px 0 0", color: "rgba(255, 255, 255, 0.7)" }}>
                    No macOS, transmissões de áudio Bluetooth estéreo (AirPods/fones) consomem alta prioridade do rádio,
                    estrangulando pacotes BLE do controle e causando lag de até 400ms nos botões.
                    Recomendamos desconectar os fones sem fio ou utilizar fone com fio (P2/USB) durante a gameplay.
                  </p>
                </div>
              </div>
            )}

            <div className="controllers-page__latency-grid">
              <div className="controllers-page__latency-field">
                <label style={{ fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                  Driver SDL no macOS (Wine / CrossOver)
                </label>
                <small style={{ color: "rgba(255, 255, 255, 0.6)", marginBottom: 6, display: "block" }}>
                  Define a camada de comunicação para jogos de Windows. Direct HIDAPI elimina o buffer MFi da Apple para controles 8BitDo.
                </small>
                <SelectField
                  theme="dark"
                  value={activeProfile.sdlDriverBackend || "auto"}
                  onChange={(e) =>
                    void persistProfile({
                      ...activeProfile,
                      sdlDriverBackend: e.target.value as "auto" | "mfi" | "hidapi",
                    })
                  }
                  options={[
                    {
                      key: "auto",
                      value: "auto",
                      label: "Automático (Otimizado - HIDAPI para 8BitDo, MFi para demais)",
                    },
                    {
                      key: "hidapi",
                      value: "hidapi",
                      label: "Direct HIDAPI (Baixa Latência - Força bypass do buffer MFi)",
                    },
                    {
                      key: "mfi",
                      value: "mfi",
                      label: "Apple GameController (MFi Nativo do macOS)",
                    },
                  ]}
                />
              </div>

              <div className="controllers-page__hw-tips">
                <span style={{ fontSize: 13, fontWeight: 600, color: "rgba(255, 255, 255, 0.9)" }}>
                  Boas Práticas de Hardware (8BitDo & Mac):
                </span>
                <ul
                  style={{
                    margin: "6px 0 0 16px",
                    padding: 0,
                    fontSize: 12,
                    color: "rgba(255, 255, 255, 0.7)",
                    lineHeight: 1.5,
                  }}
                >
                  <li>
                    <strong>Firmware 8BitDo:</strong> Utilize o app oficial <em>8BitDo Ultimate Software V2</em> no Mac via cabo USB-C para manter seu controle na última versão estável.
                  </li>
                  <li>
                    <strong>Interferência USB 3.0 / SSD:</strong> Dispositivos USB 3.0 e SSDs externos operam em 2.4 GHz e podem interferir na antena Bluetooth do Mac se ficarem muito próximos.
                  </li>
                  <li>
                    <strong>Modo de Jogo Apple:</strong> No macOS Sonoma/Sequoia em Apple Silicon, jogar em <em>Tela Cheia (Fullscreen)</em> dobra automaticamente a taxa de amostragem de Bluetooth.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <ControllerVisualDiagram
            listeningFor={listeningKeyboardFor}
            onStartListening={(target) => setListeningKeyboardFor(target)}
            isKeyboardMode={true}
            keyboardLabels={keyboardLabels}
            activeKeyboardMovement={activeProfile.keyboardMovement}
          />

          {/* Mouse Look Switch 1 + Switch 2 Native JCMS */}
          <div className="controllers-page__card" style={{ marginTop: 16, width: "100%" }}>
            <div className="controllers-page__card-header">
              <h3>
                <Mouse size={15} /> Configurações de Mouse
              </h3>
              <div className="controllers-page__subtabs">
                <button
                  type="button"
                  className={cn({ active: mouseTab === "switch1" })}
                  onClick={() => setMouseTab("switch1")}
                >
                  Switch 1 (R-Stick)
                </button>
                <button
                  type="button"
                  className={cn({ active: mouseTab === "switch2" })}
                  onClick={() => setMouseTab("switch2")}
                >
                  Switch 2 (Nativo)
                </button>
              </div>
            </div>

            {mouseTab === "switch1" ? (
              <div className="controllers-page__stack">
                <CheckboxField
                  label="Usar Mouse como Analógico Direito (Câmera)"
                  checked={activeProfile.mouseAsRightStick}
                  onChange={() =>
                    void persistProfile(
                      {
                        ...activeProfile,
                        mouseAsRightStick: !activeProfile.mouseAsRightStick,
                        mouseMode: !activeProfile.mouseAsRightStick
                          ? "auto"
                          : "touchscreen",
                      },
                      true
                    )
                  }
                />

                {activeProfile.mouseAsRightStick && (
                  <>
                    <div className="controllers-page__slider-row">
                      <span>Sensibilidade</span>
                      <strong>
                        {activeProfile.mouseSensitivity.toFixed(1)}x
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={100}
                      step={0.5}
                      value={activeProfile.mouseSensitivity}
                      onChange={(e) =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseSensitivity: Number.parseFloat(e.target.value),
                          },
                          true
                        )
                      }
                    />
                    <CheckboxField
                      label="Inverter Eixo X"
                      checked={activeProfile.mouseInvertX}
                      onChange={() =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseInvertX: !activeProfile.mouseInvertX,
                          },
                          true
                        )
                      }
                    />
                    <CheckboxField
                      label="Inverter Eixo Y"
                      checked={activeProfile.mouseInvertY}
                      onChange={() =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseInvertY: !activeProfile.mouseInvertY,
                          },
                          true
                        )
                      }
                    />
                    <SelectField
                      label="Modo de Ativação"
                      theme="dark"
                      value={activeProfile.mouseRightStickMode}
                      onChange={(e) =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseRightStickMode: e.target.value as
                              | "cursorLock"
                              | "rightDrag",
                          },
                          true
                        )
                      }
                      options={[
                        {
                          key: "cursorLock",
                          value: "cursorLock",
                          label: "Travar Cursor (FPS / Câmera livre)",
                        },
                        {
                          key: "rightDrag",
                          value: "rightDrag",
                          label: "Segurar Botão Direito + Arrastar",
                        },
                      ]}
                    />
                  </>
                )}
              </div>
            ) : (
              <div className="controllers-page__stack">
                <CheckboxField
                  label="Ativar Mouse Nativo do Switch 2 (Joy-Con Mouse Sensor)"
                  checked={activeProfile.mouseSwitch2Enabled}
                  onChange={() =>
                    void persistProfile(
                      {
                        ...activeProfile,
                        mouseSwitch2Enabled: !activeProfile.mouseSwitch2Enabled,
                      },
                      true
                    )
                  }
                />

                {activeProfile.mouseSwitch2Enabled && (
                  <>
                    <div className="controllers-page__slider-row">
                      <span>Velocidade do Ponteiro</span>
                      <strong>
                        {activeProfile.mouseSwitch2PointerSpeed.toFixed(1)}x
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={5.0}
                      step={0.1}
                      value={activeProfile.mouseSwitch2PointerSpeed}
                      onChange={(e) =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseSwitch2PointerSpeed: Number.parseFloat(
                              e.target.value
                            ),
                          },
                          true
                        )
                      }
                    />
                    <CheckboxField
                      label="Travar cursor na janela do jogo"
                      checked={activeProfile.mouseSwitch2LockCursor}
                      onChange={() =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseSwitch2LockCursor:
                              !activeProfile.mouseSwitch2LockCursor,
                          },
                          true
                        )
                      }
                    />
                    <SelectField
                      label="Botão Primário"
                      theme="dark"
                      value={activeProfile.mouseSwitch2PrimaryButton}
                      onChange={(e) =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseSwitch2PrimaryButton: e.target.value as
                              | "left"
                              | "right",
                          },
                          true
                        )
                      }
                      options={[
                        {
                          key: "left",
                          value: "left",
                          label: "Padrão (Esq = R, Dir = ZR)",
                        },
                        {
                          key: "right",
                          value: "right",
                          label: "Invertido (Dir = R, Esq = ZR)",
                        },
                      ]}
                    />
                    <SelectField
                      label="Lado do Joy-Con"
                      theme="dark"
                      value={activeProfile.mouseSwitch2Side}
                      onChange={(e) =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseSwitch2Side: e.target.value as
                              | "right"
                              | "left",
                          },
                          true
                        )
                      }
                      options={[
                        {
                          key: "right",
                          value: "right",
                          label: "Joy-Con Direito (Padrão)",
                        },
                        {
                          key: "left",
                          value: "left",
                          label: "Joy-Con Esquerdo",
                        },
                      ]}
                    />
                    <CheckboxField
                      label="Inverter Eixo Y do Ponteiro"
                      checked={activeProfile.mouseSwitch2InvertY}
                      onChange={() =>
                        void persistProfile(
                          {
                            ...activeProfile,
                            mouseSwitch2InvertY:
                              !activeProfile.mouseSwitch2InvertY,
                          },
                          true
                        )
                      }
                    />
                  </>
                )}
              </div>
            )}

            <div className="controllers-page__sync-footer">
              <Button
                theme="outline"
                size="small"
                onClick={async () => {
                  await window.electron.controllersExportMappings();
                  showSuccessToast(
                    "Mapeamentos exportados para Switch 1/2 e Blood Wine."
                  );
                }}
              >
                <RefreshCw size={14} /> Aplicar em Todos os Jogos
              </Button>
            </div>
          </div>
        </>
      )}

      <Modal
        visible={showNewProfileModal}
        title="Novo Perfil de Controle"
        description="Crie um novo perfil de remapeamento (ex: FPS, Zelda, Co-op P2, Blood Wine Xbox)."
        onClose={() => setShowNewProfileModal(false)}
      >
        <div className="controllers-page__modal-form">
          <TextField
            label="Nome do Perfil"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            placeholder="Ex: DualSense Co-op"
          />
          <div className="controllers-page__modal-actions">
            <Button
              theme="outline"
              onClick={() => setShowNewProfileModal(false)}
            >
              Cancelar
            </Button>
            <Button
              theme="primary"
              onClick={handleCreateProfile}
              disabled={!newProfileName.trim()}
            >
              Criar Perfil
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
