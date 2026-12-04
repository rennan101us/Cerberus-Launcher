import { MinusIcon, PlusIcon, VibrateIcon } from "@phosphor-icons/react";
import type { ControllerProfile } from "@types";
import { useEffect, useState } from "react";
import { useGamepadRemapCaptureStore } from "../../stores/gamepad-remap-capture.store";
import {
  Button,
  Checkbox,
  HorizontalFocusGroup,
  Typography,
  VerticalFocusGroup,
} from "../../components";

interface ControllerCalibrationSectionProps {
  activeProfile: ControllerProfile;
  stickAxes: { lx: number; ly: number; rx: number; ry: number };
  onPersist: (updated: ControllerProfile, toastMsg?: string) => void;
  onTestRumble: () => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function ControllerCalibrationSection({
  activeProfile,
  stickAxes,
  onPersist,
  onTestRumble,
}: Readonly<ControllerCalibrationSectionProps>) {
  const deadzone = activeProfile.analogDeadzone ?? 0.12;
  const enableRumble = activeProfile.enableRumble ?? true;
  const rumbleStrength = activeProfile.rumbleStrength ?? 1.0;
  const rumbleFloorBoost = activeProfile.rumbleFloorBoost ?? false;

  const leftMag = Math.hypot(stickAxes.lx, stickAxes.ly);
  const rightMag = Math.hypot(stickAxes.rx, stickAxes.ry);
  const hasDrift =
    (leftMag > deadzone && leftMag < 0.45) ||
    (rightMag > deadzone && rightMag < 0.45);

  const updateDeadzone = (next: number) => {
    const rounded = Number(clamp(next, 0.02, 0.45).toFixed(2));
    onPersist({ ...activeProfile, analogDeadzone: rounded });
  };

  const updateRumbleStrength = (next: number) => {
    const rounded = Number(clamp(next, 0.1, 2.0).toFixed(2));
    onPersist({ ...activeProfile, rumbleStrength: rounded });
  };

  const [stickTestLocked, setStickTestLocked] = useState(false);

  useEffect(() => {
    if (!stickTestLocked) return;
    useGamepadRemapCaptureStore.getState().setCapturing(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setStickTestLocked(false);
      }
    };
    globalThis.window.addEventListener("keydown", onKeyDown);
    return () => {
      globalThis.window.removeEventListener("keydown", onKeyDown);
      useGamepadRemapCaptureStore.getState().setCapturing(false);
    };
  }, [stickTestLocked]);

  return (
    <HorizontalFocusGroup regionId="bp-ctrl-calibration-row" asChild>
      <div className="bp-ctrl__two-col">
        {/* Analog Deadzone & Anti-Drift Calibration */}
        <VerticalFocusGroup regionId="bp-ctrl-deadzone-card" asChild>
          <div
            className="bp-ctrl__card"
            style={
              stickTestLocked
                ? {
                    borderColor: "#ffffff",
                    boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.45)",
                  }
                : undefined
            }
          >
        <div className="bp-ctrl__section-head">
          <div>
            <Typography variant="h5">
              Calibração e Deadzone (Anti-Drift)
            </Typography>
            <Typography color="secondary">
              {stickTestLocked
                ? "Foco travado: mova os analógicos livremente sem rolar a tela. Clique em Concluir Teste (ou Esc) para sair."
                : hasDrift
                  ? "Movimento residual detectado — aumente a deadzone"
                  : "Analógicos centralizados dentro da zona morta"}
            </Typography>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Button
              focusId="bp-ctrl-stick-test-lock-btn"
              variant={stickTestLocked ? "primary" : "secondary"}
              size="small"
              onClick={() => setStickTestLocked((prev) => !prev)}
            >
              {stickTestLocked ? "Concluir Teste" : "Testar Analógicos"}
            </Button>
            <span className="bp-ctrl__mono">{Math.round(deadzone * 100)}%</span>
          </div>
        </div>

        <div className="bp-ctrl__sticks">
          {[
            { label: "Analógico Esq (L)", x: stickAxes.lx, y: stickAxes.ly },
            { label: "Analógico Dir (R)", x: stickAxes.rx, y: stickAxes.ry },
          ].map((stick) => {
            const mag = Math.hypot(stick.x, stick.y);
            const isOutside = mag > deadzone;
            return (
              <div key={stick.label} className="bp-ctrl__stick-box">
                <div className="bp-ctrl__stick-circle">
                  <div
                    className="bp-ctrl__stick-deadzone"
                    style={{
                      width: `${deadzone * 100}%`,
                      height: `${deadzone * 100}%`,
                    }}
                  />
                  <div
                    className={
                      isOutside
                        ? "bp-ctrl__stick-dot bp-ctrl__stick-dot--active"
                        : "bp-ctrl__stick-dot"
                    }
                    style={{
                      transform: `translate(${stick.x * 38}px, ${stick.y * 38}px)`,
                    }}
                  />
                </div>
                <small>{stick.label}</small>
              </div>
            );
          })}
        </div>

        <HorizontalFocusGroup regionId="bp-ctrl-deadzone-controls" asChild>
          <div className="bp-ctrl__stepper-row">
            <Button
              focusId="bp-ctrl-deadzone-dec"
              variant="secondary"
              size="small"
              icon={<MinusIcon size={14} />}
              onClick={() => updateDeadzone(deadzone - 0.02)}
            >
              -2%
            </Button>
            <input
              type="range"
              min={0.02}
              max={0.45}
              step={0.01}
              value={deadzone}
              onChange={(e) => updateDeadzone(Number.parseFloat(e.target.value))}
              className="bp-ctrl__slider"
              aria-label="Deadzone dos analógicos"
            />
            <Button
              focusId="bp-ctrl-deadzone-inc"
              variant="secondary"
              size="small"
              icon={<PlusIcon size={14} />}
              onClick={() => updateDeadzone(deadzone + 0.02)}
            >
              +2%
            </Button>
          </div>
        </HorizontalFocusGroup>
          </div>
        </VerticalFocusGroup>

        {/* Rumble & Haptics */}
        <VerticalFocusGroup regionId="bp-ctrl-rumble-card" asChild>
          <div className="bp-ctrl__card">
        <div className="bp-ctrl__section-head">
          <div className="bp-ctrl__title-inline">
            <VibrateIcon size={18} />
            <Typography variant="h5">Vibração & Haptics (Rumble)</Typography>
          </div>
          <Button
            focusId="bp-ctrl-rumble-test"
            variant="secondary"
            size="small"
            disabled={!enableRumble}
            onClick={onTestRumble}
          >
            Testar Vibração
          </Button>
        </div>

        <Checkbox
          focusId="bp-ctrl-rumble-enable"
          label="Ativar vibração (HD Rumble)"
          checked={enableRumble}
          onChange={(checked) =>
            onPersist({ ...activeProfile, enableRumble: checked })
          }
        />

        {enableRumble ? (
          <>
            <div className="bp-ctrl__section-head">
              <Typography color="secondary">Intensidade da Vibração</Typography>
              <span className="bp-ctrl__mono">
                {Math.round(rumbleStrength * 100)}%
              </span>
            </div>

            <HorizontalFocusGroup regionId="bp-ctrl-rumble-controls" asChild>
              <div className="bp-ctrl__stepper-row">
                <Button
                  focusId="bp-ctrl-rumble-dec"
                  variant="secondary"
                  size="small"
                  icon={<MinusIcon size={14} />}
                  onClick={() => updateRumbleStrength(rumbleStrength - 0.1)}
                >
                  -10%
                </Button>
                <input
                  type="range"
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  value={rumbleStrength}
                  onChange={(e) =>
                    updateRumbleStrength(Number.parseFloat(e.target.value))
                  }
                  className="bp-ctrl__slider"
                  aria-label="Intensidade da vibração"
                />
                <Button
                  focusId="bp-ctrl-rumble-inc"
                  variant="secondary"
                  size="small"
                  icon={<PlusIcon size={14} />}
                  onClick={() => updateRumbleStrength(rumbleStrength + 0.1)}
                >
                  +10%
                </Button>
              </div>
            </HorizontalFocusGroup>

            <Checkbox
              focusId="bp-ctrl-rumble-floor-boost"
              label="Compensação de Inércia (Floor Boost para motores leves)"
              checked={rumbleFloorBoost}
              onChange={(checked) =>
                onPersist({ ...activeProfile, rumbleFloorBoost: checked })
              }
            />
          </>
        ) : null}
          </div>
        </VerticalFocusGroup>
      </div>
    </HorizontalFocusGroup>
  );
}
