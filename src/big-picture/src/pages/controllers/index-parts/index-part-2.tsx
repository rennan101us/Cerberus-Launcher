import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowCounterClockwiseIcon,
  CopyIcon,
  GameControllerIcon,
  MinusIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import type {
  ControllerModelId,
  ControllerProfile,
  ControllersState,
  SwitchButton,
} from "@types";
import { ControllerVisualDiagram } from "@renderer/pages/controllers/controller-visual-diagram";
import { getNormalizedGamepads } from "@shared";
import {
  Button,
  Checkbox,
  Chip,
  DropdownSelect,
  HorizontalFocusGroup,
  SegmentedControl,
  Typography,
  VerticalFocusGroup,
} from "../../../components";
import { EmbeddedDesktopPanel } from "../../../components/pages/game/game-settings-modal/embedded-desktop-panel";
import {
  useBigPictureToast,
  useHeaderTitle,
  useNavigationScreenActions,
} from "../../../hooks";
import { useGamepadRemapCaptureStore } from "../../../stores/gamepad-remap-capture.store";
import {
  mapGamepadIndexToPhysical,
  normalizeLogicalBindings,
  setLogicalBinding,
  swapFaceLogicalBindings,
  syncLegacyGamepadBindings,
} from "../../../helpers/gamepad-remap";
import { ControllerRemapperBoard } from "../controller-remapper-board";
import { ControllerCalibrationSection } from "../controller-calibration-section";
import { ControllerExtraButtonsSection } from "../controller-extra-buttons-section";
import { ControllerBluetoothSdlSection } from "../controller-bluetooth-sdl-section";
import { ControllerProfileNameModal } from "../controller-profile-name-modal";
import "../controllers.scss";
import {
  formatKeyLabel,
  getTabItems,
  CODE_TO_MAC_KEYCODE,
  MOUSE_BUTTON_TO_CODE,
} from "./index-part-1";
import type { MainTab, ListenTarget } from "./index-part-1";

export default function BigPictureControllersPage() {
  const { t, i18n } = useTranslation("big_picture");
  const pageTitle = t("bp_ui_ctrl_page_title", {
    defaultValue: "Controllers & Keyboards",
  });
  useHeaderTitle(pageTitle);
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const tabItems = useMemo(() => getTabItems(), [i18n.language]);

  const [state, setState] = useState<ControllersState | null>(null);
  const [selectedSlot, setSelectedSlot] = useState("0");
  const [activeTab, setActiveTab] = useState<MainTab>("gamepad");
  const [nameEditor, setNameEditor] = useState<{
    id?: string;
    name: string;
    slot: number;
  } | null>(null);
  const [listeningFor, setListeningFor] = useState<ListenTarget>(null);
  const [connectedName, setConnectedName] = useState<string | null>(null);
  const [pressedElements, setPressedElements] = useState<Set<string>>(
    () => new Set()
  );
  const [stickAxes, setStickAxes] = useState({ lx: 0, ly: 0, rx: 0, ry: 0 });
  const [mouseMode, setMouseMode] = useState<"switch1" | "switch2">("switch1");
  const [remapSecondsLeft, setRemapSecondsLeft] = useState<number>(5);
  const prevPressedRef = useRef<Set<number>>(new Set());
  const remapArmedRef = useRef<boolean>(false);
  const holdBCancelStartRef = useRef<number | null>(null);

  // Lock global Big Picture navigation & right-stick scroll while remapping
  useEffect(() => {
    const active = listeningFor !== null;
    useGamepadRemapCaptureStore.getState().setCapturing(active);
    remapArmedRef.current = false;
    holdBCancelStartRef.current = null;

    if (!active) {
      setRemapSecondsLeft(5);
      return;
    }

    setRemapSecondsLeft(5);
    const interval = window.setInterval(() => {
      setRemapSecondsLeft((prev) => {
        if (prev <= 1) {
          setListeningFor(null);
          return 5;
        }
        return prev - 1;
      });
    }, 1000);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setListeningFor(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("keydown", onKeyDown, true);
      useGamepadRemapCaptureStore.getState().setCapturing(false);
    };
  }, [listeningFor]);

  const loadState = useCallback(async () => {
    try {
      const res = await window.electron?.controllersGetState?.();
      if (res) setState(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const profiles = useMemo(() => state?.profiles ?? [], [state]);
  const activeProfileId =
    state?.playerProfileIds?.[selectedSlot] ?? profiles[0]?.id ?? "";
  const activeProfile: ControllerProfile | null = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [activeProfileId, profiles]
  );

  const persistProfile = useCallback(
    async (updated: ControllerProfile, toastMsg?: string) => {
      try {
        await window.electron?.controllersSaveProfile?.(updated, true);
        await loadState();
        if (toastMsg) showSuccessToast(toastMsg);
      } catch {
        showErrorToast(
          t("bp_ui_ctrl_save_profile_error", {
            defaultValue: "Error saving controller profile",
          })
        );
      }
    },
    [loadState, showErrorToast, showSuccessToast, t]
  );

  // Suppress global B/Select/Start navigation while listening for a button remap
  useNavigationScreenActions(
    listeningFor
      ? {
          press: {
            b: () => true,
            a: () => true,
            x: () => true,
            y: () => true,
            select: () => true,
            start: () => true,
          },
        }
      : {}
  );

  // Live gamepad polling (accurate W3C indices + stick axes + gamepad button capture)
  useEffect(() => {
    let raf = 0;
    const poll = () => {
      const pads = getNormalizedGamepads();
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        setConnectedName(pad.id);
        const nextPressed = new Set<string>();
        const nextIndices = new Set<number>();

        pad.buttons.forEach((btn, idx) => {
          const isDown = btn.pressed || btn.value > 0.45;
          if (isDown) {
            nextIndices.add(idx);
            const phys = mapGamepadIndexToPhysical(idx);
            nextPressed.add(phys);
          }
        });

        const pressedKey = Array.from(nextPressed).sort().join(",");
        const prevPressedKey = Array.from(prevPressedRef.current)
          .sort()
          .join(",");
        const nextKey = Array.from(nextIndices).sort().join(",");
        if (nextKey !== prevPressedKey) {
          setPressedElements(nextPressed);
        }
        const nextLx = Math.round((pad.axes[0] ?? 0) * 50) / 50;
        const nextLy = Math.round((pad.axes[1] ?? 0) * 50) / 50;
        const nextRx = Math.round((pad.axes[2] ?? 0) * 50) / 50;
        const nextRy = Math.round((pad.axes[3] ?? 0) * 50) / 50;
        setStickAxes((prev) =>
          prev.lx === nextLx &&
          prev.ly === nextLy &&
          prev.rx === nextRx &&
          prev.ry === nextRy
            ? prev
            : { lx: nextLx, ly: nextLy, rx: nextRx, ry: nextRy }
        );
        void pressedKey;

        // Capture physical button when listening in gamepad tab (Steam Input / RetroArch style)
        if (
          activeTab === "gamepad" &&
          listeningFor &&
          !listeningFor.startsWith("move_") &&
          activeProfile
        ) {
          if (!remapArmedRef.current) {
            // Wait-for-neutral: require all buttons released before accepting remap input
            if (nextIndices.size === 0) {
              remapArmedRef.current = true;
            }
          } else {
            // Hold B (index 1) for 900ms cancels remap safely (short press still maps B)
            if (nextIndices.has(1)) {
              if (holdBCancelStartRef.current === null) {
                holdBCancelStartRef.current = performance.now();
              } else if (
                performance.now() - holdBCancelStartRef.current >=
                900
              ) {
                holdBCancelStartRef.current = null;
                setListeningFor(null);
                prevPressedRef.current = nextIndices;
                raf = requestAnimationFrame(poll);
                return;
              }
            } else {
              holdBCancelStartRef.current = null;
            }

            for (const idx of nextIndices) {
              if (!prevPressedRef.current.has(idx)) {
                const phys = mapGamepadIndexToPhysical(idx);
                const nextLogical = setLogicalBinding(
                  normalizeLogicalBindings(activeProfile),
                  listeningFor as SwitchButton,
                  phys,
                  "replace"
                );
                const updated: ControllerProfile = {
                  ...activeProfile,
                  logicalBindings: nextLogical,
                  gamepadBindings: syncLegacyGamepadBindings(nextLogical),
                };
                setListeningFor(null);
                void persistProfile(
                  updated,
                  t("bp_ui_ctrl_btn_assigned_free", {
                    phys,
                    target: listeningFor,
                    defaultValue:
                      "Button {{phys}} assigned to {{target}} (Free Mode)",
                  })
                );
                break;
              }
            }
          }
        }
        prevPressedRef.current = nextIndices;
      } else {
        setConnectedName(null);
        setPressedElements(new Set());
        prevPressedRef.current = new Set();
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [activeProfile, activeTab, listeningFor, persistProfile, t]);

  // Keyboard & Mouse capture listener when in keyboard tab
  useEffect(() => {
    if (activeTab !== "keyboard" || !listeningFor || !activeProfile) return;

    const applyKeyCode = (macCode: number) => {
      if (listeningFor.startsWith("move_")) {
        const dir = listeningFor.replace("move_", "") as
          | "up"
          | "down"
          | "left"
          | "right";
        const updated: ControllerProfile = {
          ...activeProfile,
          keyboardMovement: {
            up: activeProfile.keyboardMovement?.up ?? 13,
            down: activeProfile.keyboardMovement?.down ?? 1,
            left: activeProfile.keyboardMovement?.left ?? 0,
            right: activeProfile.keyboardMovement?.right ?? 2,
            [dir]: macCode,
          },
        };
        setListeningFor(null);
        void persistProfile(
          updated,
          t("bp_ui_ctrl_move_assigned", {
            dir: dir.toUpperCase(),
            key: formatKeyLabel(macCode),
            defaultValue: "Movement ({{dir}}) set to {{key}}",
          })
        );
      } else {
        const nextKb: Record<string, SwitchButton> = {};
        for (const [k, v] of Object.entries(
          activeProfile.keyboardBindings || {}
        )) {
          if (v !== listeningFor) nextKb[k] = v;
        }
        nextKb[String(macCode)] = listeningFor as SwitchButton;
        const nextMouseBindings: Record<string, SwitchButton> = {};
        if (nextKb["1000"]) nextMouseBindings.left = nextKb["1000"];
        if (nextKb["1001"]) nextMouseBindings.middle = nextKb["1001"];
        if (nextKb["1002"]) nextMouseBindings.right = nextKb["1002"];
        const updated: ControllerProfile = {
          ...activeProfile,
          keyboardBindings: nextKb,
          mouseBindings: nextMouseBindings,
        };
        setListeningFor(null);
        void persistProfile(
          updated,
          t("bp_ui_ctrl_btn_set_to_key", {
            target: listeningFor,
            key: formatKeyLabel(macCode),
            defaultValue: "Button {{target}} set to {{key}}",
          })
        );
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        setListeningFor(null);
        return;
      }
      const macCode = CODE_TO_MAC_KEYCODE[e.code];
      if (typeof macCode === "number") {
        applyKeyCode(macCode);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const code = MOUSE_BUTTON_TO_CODE[e.button];
      if (typeof code === "number") {
        e.preventDefault();
        e.stopPropagation();
        applyKeyCode(code);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onMouseDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onMouseDown, true);
    };
  }, [activeProfile, activeTab, listeningFor, persistProfile, t]);

  const logicalBindings = useMemo(
    () => normalizeLogicalBindings(activeProfile),
    [activeProfile]
  );

  const handleSelectLogicalPhysical = useCallback(
    (target: SwitchButton, nextPhysical: string) => {
      if (!activeProfile) return;
      const nextLogical = setLogicalBinding(
        normalizeLogicalBindings(activeProfile),
        target,
        nextPhysical === "none" ? null : nextPhysical,
        nextPhysical === "none" ? "clear" : "replace"
      );
      const updated: ControllerProfile = {
        ...activeProfile,
        logicalBindings: nextLogical,
        gamepadBindings: syncLegacyGamepadBindings(nextLogical),
      };
      void persistProfile(
        updated,
        nextPhysical === "none"
          ? t("bp_ui_ctrl_target_unbound", {
              target,
              defaultValue: "{{target}} unbound (None)",
            })
          : `${target} → ${nextPhysical}`
      );
    },
    [activeProfile, persistProfile, t]
  );

  const handleChangeModel = useCallback(
    (model: ControllerModelId) => {
      if (!activeProfile) return;
      void persistProfile({ ...activeProfile, controllerModel: model });
    },
    [activeProfile, persistProfile]
  );

  const handleSwapFaceButtons = useCallback(() => {
    if (!activeProfile) return;
    const nextLogical = swapFaceLogicalBindings(
      normalizeLogicalBindings(activeProfile)
    );
    const updated: ControllerProfile = {
      ...activeProfile,
      logicalBindings: nextLogical,
      gamepadBindings: syncLegacyGamepadBindings(nextLogical),
    };
    void persistProfile(
      updated,
      t("bp_ui_ctrl_face_swapped", {
        defaultValue: "A/B and X/Y buttons swapped!",
      })
    );
  }, [activeProfile, persistProfile, t]);

  const handleResetDefaults = useCallback(async () => {
    if (!activeProfile) return;
    const defaultGamepad: Record<string, SwitchButton> = {
      buttonA: "B",
      buttonB: "A",
      buttonX: "Y",
      buttonY: "X",
      leftShoulder: "L",
      rightShoulder: "R",
      leftTrigger: "ZL",
      rightTrigger: "ZR",
      buttonOptions: "Minus",
      buttonMenu: "Plus",
      buttonGuide: "Home",
      buttonShare: "Capture",
      leftThumbstickButton: "L3",
      rightThumbstickButton: "R3",
      "dpad.up": "Up",
      "dpad.down": "Down",
      "dpad.left": "Left",
      "dpad.right": "Right",
    };
    const nextLogical = normalizeLogicalBindings({
      gamepadBindings: defaultGamepad,
    });
    const updated: ControllerProfile = {
      ...activeProfile,
      analogDeadzone: 0.12,
      logicalBindings: nextLogical,
      gamepadBindings: defaultGamepad,
    };
    await persistProfile(
      updated,
      t("bp_ui_ctrl_defaults_restored", {
        defaultValue: "Controller defaults restored!",
      })
    );
  }, [activeProfile, persistProfile, t]);

  const handleSelectProfile = useCallback(
    async (profileId: string) => {
      try {
        const slotIndex = Number(selectedSlot);
        await window.electron?.controllersSetPlayerProfile?.(
          slotIndex,
          profileId
        );
        await loadState();
        showSuccessToast(
          t("bp_ui_ctrl_profile_assigned", {
            player: slotIndex + 1,
            defaultValue: "Profile assigned to Player {{player}}",
          })
        );
      } catch {
        showErrorToast(
          t("bp_ui_ctrl_profile_assign_error", {
            defaultValue: "Error assigning profile",
          })
        );
      }
    },
    [loadState, selectedSlot, showErrorToast, showSuccessToast, t]
  );

  const saveProfileName = async (name: string) => {
    if (!nameEditor) return;
    if (nameEditor.id) {
      const profile = profiles.find((item) => item.id === nameEditor.id);
      if (!profile) {
        throw new Error(
          t("bp_ui_ctrl_profile_not_found", {
            defaultValue: "Profile not found",
          })
        );
      }
      await window.electron.controllersSaveProfile({ ...profile, name }, false);
    } else {
      const result = await window.electron.controllersCreateProfile(name);
      if (!result?.created?.id) {
        throw new Error(
          t("bp_ui_ctrl_profile_not_created", {
            defaultValue: "Profile not created",
          })
        );
      }
      await window.electron.controllersSetPlayerProfile(
        nameEditor.slot,
        result.created.id
      );
    }
    await loadState();
    showSuccessToast(
      t("bp_ui_ctrl_profile_saved", { defaultValue: "Profile saved" })
    );
  };

  const handleDuplicateProfile = useCallback(async () => {
    if (!activeProfile) return;
    try {
      const dup = await window.electron?.controllersDuplicateProfile?.(
        activeProfile.id
      );
      if (dup?.created?.id) {
        await window.electron?.controllersSetPlayerProfile?.(
          Number(selectedSlot),
          dup.created.id
        );
      }
      await loadState();
      showSuccessToast(
        t("bp_ui_ctrl_profile_duplicated", {
          defaultValue: "Profile duplicated!",
        })
      );
    } catch {
      showErrorToast(
        t("bp_ui_ctrl_profile_duplicate_error", {
          defaultValue: "Error duplicating profile",
        })
      );
    }
  }, [
    activeProfile,
    loadState,
    selectedSlot,
    showErrorToast,
    showSuccessToast,
    t,
  ]);

  const handleDeleteProfile = useCallback(async () => {
    if (!activeProfile || profiles.length <= 1) return;
    try {
      await window.electron?.controllersDeleteProfile?.(activeProfile.id);
      await loadState();
      showSuccessToast(
        t("bp_ui_ctrl_profile_removed", {
          name: activeProfile.name,
          defaultValue: 'Profile "{{name}}" removed',
        })
      );
    } catch {
      showErrorToast(
        t("bp_ui_ctrl_profile_remove_error", {
          defaultValue: "Error removing profile",
        })
      );
    }
  }, [
    activeProfile,
    loadState,
    profiles.length,
    showErrorToast,
    showSuccessToast,
    t,
  ]);

  const handleTestRumble = useCallback(() => {
    const pad = (navigator.getGamepads?.() ?? []).find((p) => p && p.connected);
    const actuator = (
      pad as unknown as {
        vibrationActuator?: {
          playEffect?: (t: string, opts: Record<string, number>) => void;
        };
      }
    )?.vibrationActuator;
    if (actuator?.playEffect) {
      const strength = activeProfile?.rumbleStrength ?? 1.0;
      const floorBoost = activeProfile?.rumbleFloorBoost ? 0.15 : 0;
      const strong = Math.min(1, Math.max(0.15, 0.7 * strength + floorBoost));
      const weak = Math.min(1, Math.max(0.15, 0.55 * strength + floorBoost));
      actuator.playEffect("dual-rumble", {
        duration: 380,
        strongMagnitude: strong,
        weakMagnitude: weak,
      });
      showSuccessToast(
        t("bp_ui_ctrl_rumble_test_sent", {
          percent: Math.round(strength * 100),
          defaultValue: "Vibration test sent ({{percent}}%)!",
        })
      );
    } else {
      showErrorToast(
        t("bp_ui_ctrl_rumble_none_detected", {
          defaultValue: "No vibration-capable controller detected",
        })
      );
    }
  }, [
    activeProfile?.rumbleFloorBoost,
    activeProfile?.rumbleStrength,
    showErrorToast,
    showSuccessToast,
    t,
  ]);

  const keyboardLabels = useMemo(() => {
    const map: Record<string, string> = {};
    const kb = activeProfile?.keyboardBindings ?? {};
    for (const [codeStr, btn] of Object.entries(kb)) {
      map[btn] = formatKeyLabel(Number(codeStr));
    }
    return map;
  }, [activeProfile?.keyboardBindings]);

  const slotOptions = useMemo(
    () =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((slotIndex) => ({
        value: String(slotIndex),
        label: `Player ${slotIndex + 1}`,
      })),
    []
  );

  const profileOptions = useMemo(
    () => profiles.map((p) => ({ value: p.id, label: p.name })),
    [profiles]
  );

  const mouseEnabled =
    mouseMode === "switch1"
      ? (activeProfile?.mouseAsRightStick ?? false)
      : (activeProfile?.mouseSwitch2Enabled ?? false);
  const lockCursor =
    mouseMode === "switch1"
      ? (activeProfile?.mouseRightStickMode ?? "cursorLock") === "cursorLock"
      : (activeProfile?.mouseSwitch2LockCursor ?? false);
  const mouseSens =
    mouseMode === "switch1"
      ? (activeProfile?.mouseSensitivity ?? 1.0)
      : (activeProfile?.mouseSwitch2PointerSpeed ?? 1.0);

  return (
    <VerticalFocusGroup regionId="bp-controllers-page" asChild>
      <section className="bp-ctrl">
        <div className="bp-ctrl__inner">
          <div className="bp-ctrl__header">
            <div>
              <Typography variant="h3">{pageTitle}</Typography>
              <Typography color="secondary">
                {t("bp_ui_ctrl_page_subtitle", {
                  defaultValue:
                    "Unified P1 to P8 profiles — Live testing, interactive diagram, and full Gamepad, Keyboard & Mouse mapping",
                })}
              </Typography>
            </div>
            <Chip
              variant={connectedName ? "solid" : "ghost"}
              icon={<GameControllerIcon size={16} />}
              label={
                connectedName
                  ? t("bp_ui_ctrl_connected_chip", {
                      name: connectedName,
                      defaultValue: "Connected: {{name}}",
                    })
                  : t("bp_ui_ctrl_none_connected_chip", {
                      defaultValue: "No physical controller connected",
                    })
              }
            />
          </div>

          <HorizontalFocusGroup regionId="bp-ctrl-toolbar" asChild>
            <div className="bp-ctrl__card bp-ctrl__toolbar">
              <div className="bp-ctrl__selects">
                <DropdownSelect
                  focusId="bp-ctrl-slot"
                  focusNavigationOverrides={{
                    right: {
                      type: "item",
                      itemId:
                        profileOptions.length > 0
                          ? "bp-ctrl-profile"
                          : "bp-ctrl-new",
                    },
                    down: { type: "item", itemId: "bp-ctrl-tab" },
                  }}
                  label={t("bp_ui_ctrl_player_label", {
                    defaultValue: "Player",
                  })}
                  value={selectedSlot}
                  options={slotOptions}
                  onValueChange={setSelectedSlot}
                />
                {profileOptions.length > 0 ? (
                  <DropdownSelect
                    focusId="bp-ctrl-profile"
                    focusNavigationOverrides={{
                      left: { type: "item", itemId: "bp-ctrl-slot" },
                      right: { type: "item", itemId: "bp-ctrl-new" },
                      down: { type: "item", itemId: "bp-ctrl-tab" },
                    }}
                    label={t("bp_ui_ctrl_active_profile_label", {
                      defaultValue: "Active Profile",
                    })}
                    value={activeProfile?.id ?? ""}
                    options={profileOptions}
                    onValueChange={(id) => void handleSelectProfile(id)}
                  />
                ) : null}
              </div>

              <div className="bp-ctrl__actions">
                <Button
                  focusId="bp-ctrl-new"
                  focusNavigationOrder={2}
                  focusNavigationOverrides={{
                    left: {
                      type: "item",
                      itemId:
                        profileOptions.length > 0
                          ? "bp-ctrl-profile"
                          : "bp-ctrl-slot",
                    },
                    right: { type: "item", itemId: "bp-ctrl-rename" },
                    down: { type: "item", itemId: "bp-ctrl-tab" },
                  }}
                  variant="secondary"
                  size="small"
                  icon={<PlusIcon size={15} />}
                  onClick={() =>
                    setNameEditor({ name: "", slot: Number(selectedSlot) })
                  }
                >
                  {t("bp_ui_new", { defaultValue: "New" })}
                </Button>
                <Button
                  focusId="bp-ctrl-rename"
                  focusNavigationOverrides={{
                    left: { type: "item", itemId: "bp-ctrl-new" },
                    right: { type: "item", itemId: "bp-ctrl-dup" },
                    down: { type: "item", itemId: "bp-ctrl-tab" },
                  }}
                  disabled={!activeProfile}
                  variant="secondary"
                  size="small"
                  onClick={() =>
                    activeProfile &&
                    setNameEditor({
                      id: activeProfile.id,
                      name: activeProfile.name,
                      slot: Number(selectedSlot),
                    })
                  }
                >
                  {t("bp_ui_rename", { defaultValue: "Rename" })}
                </Button>
                <Button
                  focusId="bp-ctrl-dup"
                  focusNavigationOrder={3}
                  focusNavigationOverrides={{
                    left: { type: "item", itemId: "bp-ctrl-rename" },
                    right: { type: "item", itemId: "bp-ctrl-reset-defaults" },
                    down: { type: "item", itemId: "bp-ctrl-tab" },
                  }}
                  variant="secondary"
                  size="small"
                  icon={<CopyIcon size={15} />}
                  onClick={() => void handleDuplicateProfile()}
                >
                  {t("bp_ui_duplicate", { defaultValue: "Duplicate" })}
                </Button>
                <Button
                  focusId="bp-ctrl-reset-defaults"
                  focusNavigationOrder={4}
                  focusNavigationOverrides={{
                    left: { type: "item", itemId: "bp-ctrl-dup" },
                    right:
                      profiles.length > 1
                        ? { type: "item", itemId: "bp-ctrl-del" }
                        : undefined,
                    down: { type: "item", itemId: "bp-ctrl-tab" },
                  }}
                  variant="secondary"
                  size="small"
                  icon={<ArrowCounterClockwiseIcon size={15} />}
                  onClick={() => void handleResetDefaults()}
                >
                  {t("bp_ui_ctrl_restore_defaults", {
                    defaultValue: "Restore Defaults",
                  })}
                </Button>
                <Button
                  focusId="bp-ctrl-del"
                  focusNavigationOrder={5}
                  focusNavigationOverrides={{
                    left: { type: "item", itemId: "bp-ctrl-reset-defaults" },
                    down: { type: "item", itemId: "bp-ctrl-tab" },
                  }}
                  variant="danger"
                  size="small"
                  disabled={profiles.length <= 1}
                  icon={<TrashIcon size={15} />}
                  onClick={() => void handleDeleteProfile()}
                >
                  {t("bp_ui_remove", { defaultValue: "Remove" })}
                </Button>
              </div>
            </div>
          </HorizontalFocusGroup>

          {nameEditor && (
            <ControllerProfileNameModal
              initialName={nameEditor.name}
              onSave={saveProfileName}
              onClose={() => setNameEditor(null)}
            />
          )}

          {listeningFor ? (
            <div
              className="bp-ctrl__capture-banner"
              role="status"
              aria-live="assertive"
            >
              <strong>
                {t("bp_ui_ctrl_capturing_btn", {
                  target: listeningFor,
                  defaultValue: "Capturing button for {{target}}...",
                })}
              </strong>
              <span>
                {t("bp_ui_ctrl_capturing_hint", {
                  seconds: remapSecondsLeft,
                  defaultValue:
                    "Press any button on the controller. Hold B (1s), press Esc, or wait {{seconds}}s to cancel.",
                })}
              </span>
            </div>
          ) : null}

          <SegmentedControl
            focusId="bp-ctrl-tab"
            options={tabItems}
            value={activeTab}
            onValueChange={(v) => {
              setListeningFor(null);
              setActiveTab(v as MainTab);
            }}
            ariaLabel={t("bp_ui_ctrl_config_mode_aria", {
              defaultValue: "Controller configuration mode",
            })}
          />

          {activeTab === "gamepad" ? (
            <div className="bp-ctrl__stack">
              <div className="bp-ctrl__card bp-ctrl__diagram-wrap">
                <ControllerRemapperBoard
                  selectedModel={activeProfile?.controllerModel}
                  connectedGamepadName={connectedName}
                  logicalBindings={logicalBindings}
                  pressedElements={pressedElements}
                  stickAxes={stickAxes}
                  listeningFor={
                    listeningFor && !listeningFor.startsWith("move_")
                      ? (listeningFor as SwitchButton)
                      : null
                  }
                  onChangeModel={handleChangeModel}
                  onStartListen={(btn) => setListeningFor(btn)}
                  onSelectPhysical={handleSelectLogicalPhysical}
                  onSwapFaceButtons={handleSwapFaceButtons}
                  onResetDefaults={() => void handleResetDefaults()}
                />
              </div>

              {activeProfile ? (
                <>
                  <ControllerCalibrationSection
                    activeProfile={activeProfile}
                    stickAxes={stickAxes}
                    onPersist={(updated, msg) =>
                      void persistProfile(updated, msg)
                    }
                    onTestRumble={handleTestRumble}
                  />

                  <ControllerExtraButtonsSection
                    activeProfile={activeProfile}
                    pressedElements={pressedElements}
                    onPersist={(updated, msg) =>
                      void persistProfile(updated, msg)
                    }
                  />

                  <ControllerBluetoothSdlSection
                    activeProfile={activeProfile}
                    onPersist={(updated, msg) =>
                      void persistProfile(updated, msg)
                    }
                  />
                </>
              ) : null}
            </div>
          ) : (
            <div className="bp-ctrl__stack">
              <div className="bp-ctrl__card bp-ctrl__diagram-wrap">
                <EmbeddedDesktopPanel
                  focusId="bp-ctrl-keyboard-diagram-panel"
                  actionLabel={t("bp_ui_ctrl_kb_navigate_action", {
                    defaultValue: "Navigate & Remap Keyboard",
                  })}
                  helperText={t("bp_ui_ctrl_kb_navigate_helper", {
                    defaultValue: "Press A to navigate keys and remap",
                  })}
                >
                  <ControllerVisualDiagram
                    connectedGamepadName={connectedName}
                    isKeyboardMode
                    keyboardLabels={keyboardLabels}
                    activeKeyboardMovement={activeProfile?.keyboardMovement}
                    listeningFor={listeningFor}
                    onStartListening={setListeningFor}
                  />
                </EmbeddedDesktopPanel>
              </div>

              <div className="bp-ctrl__card">
                <div className="bp-ctrl__section-head">
                  <Typography variant="h5">
                    {t("bp_ui_ctrl_mouse_settings_title", {
                      defaultValue: "Mouse Settings",
                    })}
                  </Typography>
                  <SegmentedControl
                    focusId="bp-ctrl-mouse-mode"
                    options={[
                      { value: "switch1", label: "Switch 1 (R-Stick)" },
                      {
                        value: "switch2",
                        label: t("bp_ui_ctrl_mouse_mode_switch2", {
                          defaultValue: "Switch 2 (Native)",
                        }),
                      },
                    ]}
                    value={mouseMode}
                    onValueChange={(v) =>
                      setMouseMode(v as "switch1" | "switch2")
                    }
                    ariaLabel={t("bp_ui_ctrl_mouse_mode_aria", {
                      defaultValue: "Mouse mode",
                    })}
                  />
                </div>

                <div className="bp-ctrl__mouse-grid">
                  <Checkbox
                    focusId="bp-ctrl-mouse-rstick"
                    label={
                      mouseMode === "switch1"
                        ? t("bp_ui_ctrl_mouse_as_rstick", {
                            defaultValue: "Use Mouse as Right Stick (Camera)",
                          })
                        : t("bp_ui_ctrl_mouse_switch2_sensor", {
                            defaultValue:
                              "Enable Native Switch 2 Mouse Sensor (Joy-Con)",
                          })
                    }
                    checked={mouseEnabled}
                    onChange={(checked) => {
                      if (!activeProfile) return;
                      void persistProfile(
                        mouseMode === "switch1"
                          ? { ...activeProfile, mouseAsRightStick: checked }
                          : { ...activeProfile, mouseSwitch2Enabled: checked }
                      );
                    }}
                  />
                  <Checkbox
                    focusId="bp-ctrl-mouse-lock"
                    label={t("bp_ui_ctrl_mouse_lock_cursor", {
                      defaultValue: "Lock cursor inside game window",
                    })}
                    checked={lockCursor}
                    onChange={(checked) => {
                      if (!activeProfile) return;
                      void persistProfile(
                        mouseMode === "switch1"
                          ? {
                              ...activeProfile,
                              mouseRightStickMode: checked
                                ? "cursorLock"
                                : "rightDrag",
                            }
                          : {
                              ...activeProfile,
                              mouseSwitch2LockCursor: checked,
                            }
                      );
                    }}
                  />
                  {mouseMode === "switch1" ? (
                    <>
                      <Checkbox
                        focusId="bp-ctrl-mouse-invert-x"
                        label={t("bp_ui_ctrl_mouse_invert_x", {
                          defaultValue: "Invert X Axis",
                        })}
                        checked={activeProfile?.mouseInvertX ?? false}
                        onChange={(checked) => {
                          if (!activeProfile) return;
                          void persistProfile({
                            ...activeProfile,
                            mouseInvertX: checked,
                          });
                        }}
                      />
                      <Checkbox
                        focusId="bp-ctrl-mouse-invert-y"
                        label={t("bp_ui_ctrl_mouse_invert_y", {
                          defaultValue: "Invert Y Axis",
                        })}
                        checked={activeProfile?.mouseInvertY ?? false}
                        onChange={(checked) => {
                          if (!activeProfile) return;
                          void persistProfile({
                            ...activeProfile,
                            mouseInvertY: checked,
                          });
                        }}
                      />
                    </>
                  ) : (
                    <Checkbox
                      focusId="bp-ctrl-mouse-switch2-invert-y"
                      label={t("bp_ui_ctrl_mouse_invert_y", {
                        defaultValue: "Invert Y Axis",
                      })}
                      checked={activeProfile?.mouseSwitch2InvertY ?? false}
                      onChange={(checked) => {
                        if (!activeProfile) return;
                        void persistProfile({
                          ...activeProfile,
                          mouseSwitch2InvertY: checked,
                        });
                      }}
                    />
                  )}
                </div>

                {mouseMode === "switch2" && (
                  <div className="bp-ctrl__advanced-block">
                    <div className="bp-ctrl__section-head">
                      <Typography color="secondary">
                        {t("bp_ui_ctrl_mouse_switch2_side", {
                          defaultValue: "Joy-Con Mouse Side",
                        })}
                      </Typography>
                      <SegmentedControl
                        focusId="bp-ctrl-mouse-switch2-side"
                        options={[
                          {
                            value: "left",
                            label: t("bp_ui_ctrl_side_left", {
                              defaultValue: "Left",
                            }),
                          },
                          {
                            value: "right",
                            label: t("bp_ui_ctrl_side_right", {
                              defaultValue: "Right",
                            }),
                          },
                        ]}
                        value={activeProfile?.mouseSwitch2Side ?? "right"}
                        onValueChange={(v) => {
                          if (!activeProfile) return;
                          void persistProfile({
                            ...activeProfile,
                            mouseSwitch2Side: v as "left" | "right",
                          });
                        }}
                        ariaLabel={t("bp_ui_ctrl_mouse_switch2_side", {
                          defaultValue: "Joy-Con Mouse Side",
                        })}
                      />
                    </div>
                    <div className="bp-ctrl__section-head">
                      <Typography color="secondary">
                        {t("bp_ui_ctrl_mouse_switch2_primary_btn", {
                          defaultValue: "Primary Click Button",
                        })}
                      </Typography>
                      <SegmentedControl
                        focusId="bp-ctrl-mouse-switch2-primary-btn"
                        options={[
                          {
                            value: "left",
                            label: t("bp_ui_ctrl_side_left", {
                              defaultValue: "Left",
                            }),
                          },
                          {
                            value: "right",
                            label: t("bp_ui_ctrl_side_right", {
                              defaultValue: "Right",
                            }),
                          },
                        ]}
                        value={
                          activeProfile?.mouseSwitch2PrimaryButton ?? "left"
                        }
                        onValueChange={(v) => {
                          if (!activeProfile) return;
                          void persistProfile({
                            ...activeProfile,
                            mouseSwitch2PrimaryButton: v as "left" | "right",
                          });
                        }}
                        ariaLabel={t("bp_ui_ctrl_mouse_switch2_primary_btn", {
                          defaultValue: "Primary Click Button",
                        })}
                      />
                    </div>
                  </div>
                )}

                <div className="bp-ctrl__advanced-block">
                  <div className="bp-ctrl__section-head">
                    <Typography color="secondary">
                      {t("bp_ui_ctrl_mouse_sensitivity", {
                        defaultValue: "Mouse Sensitivity",
                      })}
                    </Typography>
                    <span className="bp-ctrl__mono">
                      {mouseSens.toFixed(2)}x
                    </span>
                  </div>
                  <HorizontalFocusGroup regionId="bp-ctrl-mouse-sens" asChild>
                    <div className="bp-ctrl__stepper-row">
                      <Button
                        focusId="bp-ctrl-mouse-sens-dec"
                        variant="secondary"
                        size="small"
                        icon={<MinusIcon size={14} />}
                        onClick={() => {
                          if (!activeProfile) return;
                          const nextVal = Number(
                            Math.max(0.2, mouseSens - 0.1).toFixed(2)
                          );
                          void persistProfile(
                            mouseMode === "switch1"
                              ? { ...activeProfile, mouseSensitivity: nextVal }
                              : {
                                  ...activeProfile,
                                  mouseSwitch2PointerSpeed: nextVal,
                                }
                          );
                        }}
                      >
                        -0.1x
                      </Button>
                      <input
                        type="range"
                        min={0.2}
                        max={mouseMode === "switch1" ? 10.0 : 3.0}
                        step={0.05}
                        value={mouseSens}
                        onChange={(e) => {
                          if (!activeProfile) return;
                          const nextVal = Number(e.target.value);
                          void persistProfile(
                            mouseMode === "switch1"
                              ? { ...activeProfile, mouseSensitivity: nextVal }
                              : {
                                  ...activeProfile,
                                  mouseSwitch2PointerSpeed: nextVal,
                                }
                          );
                        }}
                        className="bp-ctrl__slider"
                      />
                      <Button
                        focusId="bp-ctrl-mouse-sens-inc"
                        variant="secondary"
                        size="small"
                        icon={<PlusIcon size={14} />}
                        onClick={() => {
                          if (!activeProfile) return;
                          const maxVal = mouseMode === "switch1" ? 10.0 : 3.0;
                          const nextVal = Number(
                            Math.min(maxVal, mouseSens + 0.1).toFixed(2)
                          );
                          void persistProfile(
                            mouseMode === "switch1"
                              ? { ...activeProfile, mouseSensitivity: nextVal }
                              : {
                                  ...activeProfile,
                                  mouseSwitch2PointerSpeed: nextVal,
                                }
                          );
                        }}
                      >
                        +0.1x
                      </Button>
                    </div>
                  </HorizontalFocusGroup>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </VerticalFocusGroup>
  );
}
