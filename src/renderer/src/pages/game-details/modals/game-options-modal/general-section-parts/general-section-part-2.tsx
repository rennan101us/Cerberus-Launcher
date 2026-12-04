import { useTranslation } from "react-i18next";
import { getClassicsDiscLabel, getGameExecutableFilters, getNextClassicsDiscLabel, getRetroArchRomExtensions, stripFileExtension, platformToRetroArchPlatform } from "@shared";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Button, CheckboxField, ConfirmationModal, TextField } from "@renderer/components";
import { useToast } from "@renderer/hooks";
import type { ClassicsDisc } from "@types";
import { DeviceDesktopIcon, FileIcon } from "@primer/octicons-react";
import { X, FolderOpen, ChevronDown, Disc3, RefreshCw } from "lucide-react";
import { gameDetailsContext } from "@renderer/context";
import { useFileIcons } from "@renderer/hooks/use-file-icons";
import { usePs4PkgPicker } from "@renderer/components/ps4-pkg-job/ps4-pkg-job-host";
import { getDiscRegion, getSkuRegionFlag, isPs4GameFolder, platformToSystem } from "@renderer/helpers";
import { ButtonLabel } from "./general-section-part-1";
import type { ClassicsDiscSectionProps } from "./general-section-part-1";

export function ClassicsDiscSection({ game }: Readonly<ClassicsDiscSectionProps>) {
  const { t } = useTranslation("game_details");
  const { updateGame } = useContext(gameDetailsContext);
  const discs: ClassicsDisc[] = game.discs ?? [];
  const executableIcons = useFileIcons(
    discs.filter((disc) => disc.isExecutable).map((disc) => disc.path)
  );
  const system = useMemo(
    () => platformToSystem(game.platform),
    [game.platform]
  );

  const { showErrorToast } = useToast();
  const ps4Pkg = usePs4PkgPicker(game.shop, game.objectId, "any", () => {
    void updateGame();
  });
  const ps4Update = usePs4PkgPicker(game.shop, game.objectId, "update");
  const isPkgBusy = ps4Pkg.isBusy || ps4Update.isBusy;
  // An update needs a PS4 game folder: a disc's or an installed port's.
  const [hasPs4GameFolder, setHasPs4GameFolder] = useState(false);
  const discKey = discs.map((disc) => disc.path).join("|");

  useEffect(() => {
    if (system !== "ps4") {
      setHasPs4GameFolder(false);
      return;
    }
    let active = true;
    void window.electron
      .hasPs4GameFolder(game.shop, game.objectId)
      .then((has) => {
        if (active) setHasPs4GameFolder(has);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [system, game.shop, game.objectId, discKey]);
  const [portToUninstall, setPortToUninstall] = useState<ClassicsDisc | null>(
    null
  );
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement>(null);

  const selectedDisc =
    discs.find((d) => d.path === game.selectedDiscPath) ?? discs[0] ?? null;

  const renderDiscIcon = (disc: ClassicsDisc | null) => {
    if (disc?.recompilationSlug) {
      return disc.iconUrl ? (
        <img
          src={disc.iconUrl}
          alt=""
          width={18}
          height={18}
          className="disc-field__icon disc-field__icon--image"
        />
      ) : (
        <DeviceDesktopIcon size={18} className="disc-field__icon" />
      );
    }

    if (disc?.isExecutable) {
      const fileIcon = executableIcons[disc.path];

      return fileIcon ? (
        <img
          src={fileIcon}
          alt=""
          width={18}
          height={18}
          className="disc-field__icon"
        />
      ) : (
        <FileIcon size={18} className="disc-field__icon" />
      );
    }

    const region = disc ? getDiscRegion(disc) : null;

    if (!region) return <Disc3 size={18} className="disc-field__icon" />;

    return (
      <img
        src={getSkuRegionFlag(region)}
        alt={region}
        title={region}
        className="disc-field__flag"
      />
    );
  };

  useEffect(() => {
    if (!isDropdownOpen) return undefined;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isDropdownOpen]);

  useEffect(() => {
    if (!isAddMenuOpen) return undefined;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        addMenuRef.current &&
        !addMenuRef.current.contains(event.target as Node)
      ) {
        setIsAddMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isAddMenuOpen]);

  const handleSelectDisc = async (path: string) => {
    setIsDropdownOpen(false);
    await window.electron.updateClassicsDisc(game.shop, game.objectId, {
      selectedDiscPath: path,
    });
    await updateGame();
  };

  const handleToggleDontAsk = async (checked: boolean) => {
    await window.electron.updateClassicsDisc(game.shop, game.objectId, {
      dontAskDiscSelection: checked,
    });
    await updateGame();
  };

  const addDiscFromPath = async (fullPath: string, isExecutable = false) => {
    const fileName = fullPath.split(/[\\/]/).pop() ?? fullPath;
    await window.electron.updateClassicsDisc(game.shop, game.objectId, {
      addDisc: {
        path: fullPath,
        label: isExecutable
          ? stripFileExtension(fileName)
          : getNextClassicsDiscLabel(discs),
        fileName,
        ...(isExecutable ? { isExecutable } : {}),
      },
      selectedDiscPath: fullPath,
    });
    await updateGame();
  };

  const handleAddExecutable = async () => {
    setIsAddMenuOpen(false);
    const res = await window.electron.showOpenDialog({
      properties: ["openFile"],
      filters: getGameExecutableFilters(window.electron.platform, {
        executable: t("executable_label"),
        allFiles: t("all_files"),
      }),
    });
    if (res.canceled || !res.filePaths[0]) return;
    await addDiscFromPath(res.filePaths[0], true);
  };

  const handleAddDiscFile = async () => {
    setIsAddMenuOpen(false);
    if (system === "ps4") {
      await ps4Pkg.pick();
      return;
    }
    const retroArchPlatform = platformToRetroArchPlatform(game.platform);
    let extensions = ["*"];
    if (retroArchPlatform) {
      extensions = getRetroArchRomExtensions(retroArchPlatform);
    } else if (system) {
      extensions = await window.electron.getEmulatorRomExtensions(system);
    }
    const res = await window.electron.showOpenDialog({
      properties: ["openFile"],
      filters: [
        { name: t("rom_file"), extensions },
        { name: t("all_files"), extensions: ["*"] },
      ],
    });
    if (res.canceled || !res.filePaths[0]) return;
    await addDiscFromPath(res.filePaths[0]);
  };

  const handleAddDiscFolder = async () => {
    setIsAddMenuOpen(false);
    const res = await window.electron.showOpenDialog({
      properties: ["openDirectory"],
    });
    if (res.canceled || !res.filePaths[0]) return;
    if (system === "ps4" && !(await isPs4GameFolder(res.filePaths[0]))) {
      showErrorToast(t("ps4_folder_missing_eboot"));
      return;
    }
    await addDiscFromPath(res.filePaths[0]);
  };

  const discSubtitle = (disc: ClassicsDisc) =>
    disc.recompilationSlug ? t("pc_version") : disc.fileName;

  const uninstallPort = async () => {
    const slug = portToUninstall?.recompilationSlug;
    setPortToUninstall(null);
    if (!slug) return;

    const result = await window.electron.uninstallRecompilation({
      objectId: game.objectId,
      slug,
    });
    if (!result.ok && result.reason !== "not_installed") {
      showErrorToast(t("uninstall_failed", { ns: "recompilation" }));
    }
    await updateGame();
  };

  const handleRemoveDisc = async (path: string) => {
    const port = discs.find(
      (disc) => disc.path === path && disc.recompilationSlug
    );
    if (port) {
      setPortToUninstall(port);
      return;
    }

    await window.electron.updateClassicsDisc(game.shop, game.objectId, {
      removeDiscPath: path,
    });
    await updateGame();
  };

  const handleOpenDiscLocation = () => {
    if (selectedDisc) window.electron.showItemInFolder(selectedDisc.path);
  };

  return (
    <div className="game-options-modal__section">
      <div className="game-options-modal__header">
        <h2>{t("discs_section_title")}</h2>
        <h4 className="game-options-modal__header-description">
          {t("discs_section_description")}
        </h4>
      </div>

      <div className="disc-field">
        <div className="disc-field__row">
          {discs.length > 0 ? (
            <div className="disc-field__dropdown" ref={dropdownRef}>
              <button
                type="button"
                className="disc-field__trigger"
                onClick={() => setIsDropdownOpen((prev) => !prev)}
              >
                {renderDiscIcon(selectedDisc)}
                <span className="disc-field__text">
                  <span className="disc-field__label">
                    {selectedDisc && getClassicsDiscLabel(selectedDisc)}
                  </span>
                  <span className="disc-field__filename">
                    {selectedDisc && discSubtitle(selectedDisc)}
                  </span>
                </span>
                <ChevronDown
                  size={18}
                  className={`disc-field__chevron ${
                    isDropdownOpen ? "disc-field__chevron--open" : ""
                  }`}
                />
              </button>

              <div
                className={`disc-field__menu ${
                  isDropdownOpen ? "disc-field__menu--open" : ""
                }`}
              >
                {discs.map((disc) => {
                  const isActive = selectedDisc?.path === disc.path;
                  return (
                    <button
                      key={disc.path}
                      type="button"
                      className={`disc-field__option ${
                        isActive ? "disc-field__option--active" : ""
                      }`}
                      onClick={() => void handleSelectDisc(disc.path)}
                    >
                      {renderDiscIcon(disc)}
                      <span className="disc-field__text">
                        <span className="disc-field__label">
                          {getClassicsDiscLabel(disc)}
                        </span>
                        <span className="disc-field__filename">
                          {discSubtitle(disc)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="disc-field__dropdown">
              <TextField
                value=""
                readOnly
                theme="dark"
                disabled
                placeholder={t("no_discs_found")}
              />
            </div>
          )}

          <div className="disc-field__add" ref={addMenuRef}>
            <Button
              type="button"
              theme="outline"
              onClick={() => setIsAddMenuOpen((prev) => !prev)}
            >
              {t("add_menu")}
              <ChevronDown
                size={14}
                className={`disc-field__chevron ${
                  isAddMenuOpen ? "disc-field__chevron--open" : ""
                }`}
              />
            </Button>

            <div
              className={`disc-field__menu disc-field__menu--add ${
                isAddMenuOpen ? "disc-field__menu--open" : ""
              }`}
            >
              <button
                type="button"
                className="disc-field__option"
                onClick={() => void handleAddDiscFile()}
                disabled={isPkgBusy}
              >
                <Disc3 size={16} className="disc-field__icon" />
                <span className="disc-field__label">
                  {t("add_disc_option")}
                </span>
              </button>
              <button
                type="button"
                className="disc-field__option"
                onClick={() => void handleAddExecutable()}
              >
                <FileIcon size={16} className="disc-field__icon" />
                <span className="disc-field__label">
                  {t("add_executable_option")}
                </span>
              </button>
              {(system === "ps3" || system === "ps4") && (
                <button
                  type="button"
                  className="disc-field__option"
                  onClick={() => void handleAddDiscFolder()}
                >
                  <FolderOpen size={16} className="disc-field__icon" />
                  <span className="disc-field__label">
                    {t("add_folder_option")}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {discs.length > 1 && (
          <CheckboxField
            label={t("dont_ask_disc_again")}
            checked={Boolean(game.dontAskDiscSelection)}
            onChange={(e) => void handleToggleDontAsk(e.target.checked)}
          />
        )}

        {(selectedDisc || hasPs4GameFolder) && (
          <div className="disc-field__actions">
            {selectedDisc && (
              <Button
                type="button"
                theme="outline"
                onClick={handleOpenDiscLocation}
                title={t("open_disc_location")}
              >
                <FolderOpen size={14} />
                <ButtonLabel>{t("open_disc_location")}</ButtonLabel>
              </Button>
            )}
            {hasPs4GameFolder && (
              <Button
                type="button"
                theme="outline"
                onClick={() => void ps4Update.pick()}
                disabled={isPkgBusy}
                title={t("apply_ps4_update")}
              >
                <RefreshCw size={14} />
                <ButtonLabel>{t("apply_ps4_update")}</ButtonLabel>
              </Button>
            )}
            {selectedDisc && (
              <Button
                type="button"
                theme="danger"
                onClick={() => void handleRemoveDisc(selectedDisc.path)}
                title={t("remove_selected_disc")}
              >
                <X size={14} />
                <ButtonLabel>{t("remove_selected_disc")}</ButtonLabel>
              </Button>
            )}
          </div>
        )}
      </div>

      <ConfirmationModal
        visible={portToUninstall !== null}
        title={t("uninstall_title", {
          ns: "recompilation",
          name: portToUninstall?.label,
        })}
        descriptionText={t("uninstall_description", { ns: "recompilation" })}
        confirmButtonLabel={t("uninstall", { ns: "recompilation" })}
        cancelButtonLabel={t("cancel", { ns: "recompilation" })}
        onClose={() => setPortToUninstall(null)}
        onConfirm={() => void uninstallPort()}
      />
    </div>
  );
}
