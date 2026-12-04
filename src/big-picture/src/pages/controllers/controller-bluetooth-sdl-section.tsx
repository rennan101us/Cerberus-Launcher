import { useCallback, useEffect, useState } from "react";
import {
  ArrowsClockwiseIcon,
  LightningIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import type { BluetoothDiagnosticsResult, ControllerProfile } from "@types";
import { Button, DropdownSelect, Typography } from "../../components";
import { useBigPictureToast } from "../../hooks";

const SDL_DRIVER_OPTIONS = [
  {
    value: "auto",
    label: "Automático (Otimizado — HIDAPI para 8BitDo, MFi para demais)",
  },
  {
    value: "hidapi",
    label: "Direct HIDAPI (Baixa Latência — bypass do buffer MFi)",
  },
  {
    value: "mfi",
    label: "Apple GameController (MFi Nativo do macOS)",
  },
];

interface ControllerBluetoothSdlSectionProps {
  activeProfile: ControllerProfile;
  onPersist: (updated: ControllerProfile, toastMsg?: string) => void;
}

export function ControllerBluetoothSdlSection({
  activeProfile,
  onPersist,
}: Readonly<ControllerBluetoothSdlSectionProps>) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [bluetoothDiag, setBluetoothDiag] =
    useState<BluetoothDiagnosticsResult | null>(null);
  const [isResettingDaemon, setIsResettingDaemon] = useState(false);

  const loadDiagnostics = useCallback(async () => {
    try {
      const diag = await window.electron?.controllersGetBluetoothDiagnostics?.();
      if (diag) setBluetoothDiag(diag);
    } catch {
      // ignore on non-macOS or unavailable IPC
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  const handleResetBluetoothDaemon = useCallback(async () => {
    setIsResettingDaemon(true);
    try {
      const res = await window.electron?.controllersResetBluetoothDaemon?.();
      if (res?.success) {
        showSuccessToast(
          res.message || "Buffer Bluetooth (gamecontrollerd) reiniciado!"
        );
        await loadDiagnostics();
      } else {
        showErrorToast(
          res?.message || "Não foi possível reiniciar o daemon Bluetooth"
        );
      }
    } catch {
      showErrorToast("Erro ao reiniciar o serviço Bluetooth do macOS");
    } finally {
      setIsResettingDaemon(false);
    }
  }, [loadDiagnostics, showErrorToast, showSuccessToast]);

  return (
    <div className="bp-ctrl__card bp-ctrl__card--latency">
      <div className="bp-ctrl__section-head">
        <div className="bp-ctrl__title-inline">
          <LightningIcon size={18} color="#eab308" />
          <Typography variant="h5">
            Otimização de Latência & Bluetooth (macOS) + Driver SDL
          </Typography>
        </div>
        <Button
          focusId="bp-ctrl-bt-reset"
          variant="secondary"
          size="small"
          disabled={isResettingDaemon}
          icon={<ArrowsClockwiseIcon size={15} />}
          onClick={() => void handleResetBluetoothDaemon()}
        >
          {isResettingDaemon ? "Limpando buffer..." : "Limpar Buffer Bluetooth"}
        </Button>
      </div>

      {bluetoothDiag?.hasAirPodsOrAudioConnected ? (
        <div className="bp-ctrl__audio-alert">
          <WarningIcon size={20} color="#f59e0b" />
          <div>
            <strong>
              Atenção: Dispositivo de áudio Bluetooth ativo (
              {bluetoothDiag.connectedAudioDevices.join(", ")}).
            </strong>
            <p>
              No macOS, transmissões de áudio Bluetooth estéreo (AirPods/fones)
              consomem alta prioridade do rádio, causando lag de até 400ms nos
              botões. Prefira fone com fio (P2/USB) durante a gameplay.
            </p>
          </div>
        </div>
      ) : null}

      <div className="bp-ctrl__two-col">
        <div className="bp-ctrl__advanced-block">
          <DropdownSelect
            focusId="bp-ctrl-sdl-driver"
            label="Driver SDL no macOS (Wine / CrossOver)"
            value={activeProfile.sdlDriverBackend || "auto"}
            options={SDL_DRIVER_OPTIONS}
            onValueChange={(value) =>
              onPersist(
                {
                  ...activeProfile,
                  sdlDriverBackend: value as "auto" | "mfi" | "hidapi",
                },
                "Driver SDL atualizado!"
              )
            }
          />
          <Typography color="secondary">
            Define a camada de comunicação para jogos de Windows no macOS.
            Direct HIDAPI elimina o buffer MFi da Apple para controles 8BitDo e
            reduz latência.
          </Typography>
        </div>

        <div className="bp-ctrl__hw-tips">
          <Typography variant="label">
            Boas Práticas de Hardware (8BitDo & Mac)
          </Typography>
          <ul>
            <li>
              <strong>Firmware 8BitDo:</strong> Mantenha o firmware atualizado
              pelo <em>8BitDo Ultimate Software V2</em> via USB-C.
            </li>
            <li>
              <strong>Interferência USB 3.0 / SSD:</strong> Dispositivos USB 3.0
              operam em 2.4 GHz e podem interferir na antena Bluetooth se
              estiverem muito próximos.
            </li>
            <li>
              <strong>Modo de Jogo Apple:</strong> Em Apple Silicon, jogar em{" "}
              <em>Tela Cheia (Fullscreen)</em> dobra automaticamente a taxa de
              amostragem Bluetooth.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
