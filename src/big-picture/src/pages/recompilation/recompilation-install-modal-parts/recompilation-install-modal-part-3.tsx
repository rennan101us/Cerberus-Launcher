import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@shared";
import { Modal } from "@renderer/components/modal/modal";
import { GameDetailsContextProvider } from "@renderer/context";
import "@renderer/components/setup-modal/setup-modal.scss";
import "../recompilation-install-modal.scss";
import { InstallModalContent } from "./recompilation-install-modal-part-2";
import type { RecompilationInstallModalProps } from "./recompilation-install-modal-part-1";

export function RecompilationInstallModal({
  visible,
  details,
  installAsset,
  install,
  rom,
  openOnUpdate,
  onClose,
}: Readonly<RecompilationInstallModalProps>) {
  const { t } = useTranslation("recompilation");
  const [freeSpace, setFreeSpace] = useState<number | null>(null);

  return (
    <Modal
      visible={visible}
      title={
        <div className="setup-modal__header">
          <h2 className="setup-modal__header-title">
            {t("install_title", { name: details.name })}
          </h2>
        </div>
      }
      description={
        freeSpace === null
          ? undefined
          : t("install_free_space", { size: formatBytes(freeSpace) })
      }
      onClose={onClose}
    >
      {visible && (
        <GameDetailsContextProvider
          objectId={details.game.objectId}
          gameTitle={details.game.title}
          shop="launchbox"
          syncHeaderTitle={false}
        >
          <InstallModalContent
            details={details}
            installAsset={installAsset}
            install={install}
            rom={rom}
            openOnUpdate={openOnUpdate}
            onClose={onClose}
            onFreeSpaceChange={setFreeSpace}
          />
        </GameDetailsContextProvider>
      )}
    </Modal>
  );
}
