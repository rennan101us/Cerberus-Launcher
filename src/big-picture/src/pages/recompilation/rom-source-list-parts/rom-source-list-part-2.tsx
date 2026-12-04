import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@renderer/components/button/button";
import { useAppSelector } from "@renderer/hooks";
import "@renderer/pages/game-details/modals/repacks-modal.scss";
import "../recompilation-install-modal.scss";
import { RomSourceList } from "./rom-source-list-part-1";
import type { RomSourceListProps } from "./rom-source-list-part-1";

export function RomSourcesPanel({
  objectId,
  gameTitle,
  onStarted,
}: Readonly<Omit<RomSourceListProps, "downloadPath">>) {
  const { t } = useTranslation("recompilation");
  const userPreferences = useAppSelector(
    (state) => state.userPreferences.value
  );
  const [downloadPath, setDownloadPath] = useState("");

  useEffect(() => {
    if (userPreferences?.downloadsPath) {
      setDownloadPath(userPreferences.downloadsPath);
      return;
    }
    void window.electron.getDefaultDownloadsPath().then(setDownloadPath);
  }, [userPreferences?.downloadsPath]);

  const changeDownloadPath = async () => {
    const { filePaths } = await window.electron.showOpenDialog({
      defaultPath: downloadPath,
      properties: ["openDirectory"],
    });
    const [folder] = filePaths ?? [];
    if (folder) setDownloadPath(folder);
  };

  return (
    <>
      <div className="recompilation-install__location">
        <span className="recompilation-install__choice-text">
          <span className="recompilation-install__choice-info">
            {t("rom_download_to")}
          </span>
          <span
            className="recompilation-install__location-path"
            title={downloadPath}
          >
            {downloadPath}
          </span>
        </span>
        <Button theme="outline" onClick={changeDownloadPath}>
          {t("rom_change_folder")}
        </Button>
      </div>
      <RomSourceList
        objectId={objectId}
        gameTitle={gameTitle}
        downloadPath={downloadPath}
        onStarted={onStarted}
      />
    </>
  );
}
