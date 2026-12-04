import { useCallback, useEffect, useState } from "react";
import {
  FolderOpenIcon,
  HardDrivesIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import type { LibraryGame } from "@types";

interface StorageDriveInfo {
  root: string;
  label: string;
  free: number;
  total: number;
}
import {
  Button,
  DropdownSelect,
  HorizontalFocusGroup,
  Typography,
} from "../../../common";
import { useBigPictureToast } from "../../../../hooks";
import { SettingsSection } from "../../../../pages/settings/settings-section";

interface GameStorageTransferSectionProps {
  game: LibraryGame;
}

function formatGigabytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "";
  const gb = bytes / 1024 ** 3;
  return `${gb.toFixed(1)} GB livres`;
}

export function GameStorageTransferSection({
  game,
}: Readonly<GameStorageTransferSectionProps>) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [drives, setDrives] = useState<StorageDriveInfo[]>([]);
  const [targetDrive, setTargetDrive] = useState("");
  const [transferring, setTransferring] = useState(false);

  const hasGamePath = Boolean(
    game.executablePath || game.switchPortedAppPath
  );
  const hasDownloadPath = Boolean(game.download?.downloadPath);

  useEffect(() => {
    window.electron
      ?.getAvailableDrives?.()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setDrives(list);
          setTargetDrive((prev) => prev || list[0].root);
        }
      })
      .catch(() => {});
  }, []);

  const handleOpenGameFolder = useCallback(async () => {
    try {
      if (game.executablePath) {
        await window.electron.openGameExecutablePath(game.shop, game.objectId);
      } else if (game.switchPortedAppPath) {
        await window.electron.showItemInFolder(game.switchPortedAppPath);
      }
    } catch {
      showErrorToast("Não foi possível abrir a pasta do jogo.");
    }
  }, [game.executablePath, game.objectId, game.shop, game.switchPortedAppPath, showErrorToast]);

  const handleOpenDownloadFolder = useCallback(async () => {
    if (!game.download?.downloadPath) return;
    try {
      await window.electron.showItemInFolder(game.download.downloadPath);
    } catch {
      showErrorToast("Não foi possível abrir a pasta de download.");
    }
  }, [game.download?.downloadPath, showErrorToast]);

  const handleTransfer = useCallback(async () => {
    if (!targetDrive || transferring) return;
    setTransferring(true);
    try {
      const res = await window.electron.transferGameFiles(
        game.shop,
        game.objectId,
        targetDrive
      );
      if (res?.ok) {
        globalThis.window.dispatchEvent(new Event("library-update"));
        showSuccessToast("Jogo movido com sucesso!");
      } else {
        showErrorToast(res?.error || "Falha ao mover jogo para o disco selecionado.");
      }
    } catch {
      showErrorToast("Erro ao transferir arquivos do jogo.");
    } finally {
      setTransferring(false);
    }
  }, [game.objectId, game.shop, showErrorToast, showSuccessToast, targetDrive, transferring]);

  const handleCancelTransfer = useCallback(async () => {
    try {
      await window.electron.cancelGameTransfer(game.shop, game.objectId);
      setTransferring(false);
    } catch {
      // ignore
    }
  }, [game.objectId, game.shop]);

  if (!hasGamePath && !hasDownloadPath) return null;

  return (
    <SettingsSection
      className="game-launch-settings-tab__section"
      title="Pastas e Armazenamento"
      description="Abra a pasta do jogo no sistema ou mova a instalação para outro disco."
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <HorizontalFocusGroup
          regionId="game-launch-storage-folders"
          style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
        >
          {hasGamePath ? (
            <Button
              focusId="game-launch-open-game-folder"
              variant="secondary"
              size="small"
              icon={<FolderOpenIcon size={16} />}
              onClick={() => void handleOpenGameFolder()}
            >
              Abrir Pasta do Jogo
            </Button>
          ) : null}
          {hasDownloadPath ? (
            <Button
              focusId="game-launch-open-download-folder"
              variant="secondary"
              size="small"
              icon={<FolderOpenIcon size={16} />}
              onClick={() => void handleOpenDownloadFolder()}
            >
              Abrir Pasta de Download
            </Button>
          ) : null}
        </HorizontalFocusGroup>

        {hasGamePath && drives.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Typography color="secondary">Mover jogo para outro disco</Typography>
            <HorizontalFocusGroup
              regionId="game-launch-transfer-drive"
              style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}
            >
              <DropdownSelect
                focusId="game-launch-transfer-drive-select"
                ariaLabel="Disco de destino"
                value={targetDrive}
                options={drives.map((d) => ({
                  value: d.root,
                  label: `${d.label || d.root}${d.free ? ` (${formatGigabytes(d.free)})` : ""}`,
                }))}
                onValueChange={(val) => setTargetDrive(val)}
              />
              {transferring ? (
                <Button
                  focusId="game-launch-transfer-cancel"
                  variant="danger"
                  size="small"
                  icon={<XCircleIcon size={16} />}
                  onClick={() => void handleCancelTransfer()}
                >
                  Cancelar Transferência
                </Button>
              ) : (
                <Button
                  focusId="game-launch-transfer-start"
                  variant="primary"
                  size="small"
                  icon={<HardDrivesIcon size={16} />}
                  disabled={!targetDrive}
                  onClick={() => void handleTransfer()}
                >
                  Mover Jogo
                </Button>
              )}
            </HorizontalFocusGroup>
          </div>
        ) : null}
      </div>
    </SettingsSection>
  );
}
