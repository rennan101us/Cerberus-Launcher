import { getDiscRegion, getSkuRegionFlag } from "@renderer/helpers";
import type { LibraryGame } from "@types";
import { FileIcon } from "@phosphor-icons/react";
import { getClassicsDiscLabel } from "@shared";
import { useFileIcons } from "@renderer/hooks/use-file-icons";
import { Disc3, Trash } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, DropdownSelect, HorizontalFocusGroup } from "../../../../common";
import { ConfirmationModal } from "../../../../modals";
import { SettingsSection } from "../../../../../pages/settings/settings-section";
import { GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID, REGION_LABELS, GAME_LAUNCH_SETTINGS_EMPTY_ADD_EXECUTABLE_ID, GAME_LAUNCH_SETTINGS_ADD_DISC_FILE_ID, GAME_LAUNCH_SETTINGS_ADD_DISC_EXECUTABLE_ID, GAME_LAUNCH_SETTINGS_DONT_ASK_DISC_ID } from "./launch-tab-part-1";
import type { LaunchboxDiscsSectionProps } from "./launch-tab-part-1";

export function LaunchboxDiscsSection({
  discs,
  selectedDisc,
  dontAskDiscSelection,
  onSelectDisc,
  onAddDiscFile,
  onAddExecutableFile,
  onRemoveSelectedDisc,
  onRemoveAllDiscs,
  onUninstallPort,
  onToggleDontAskDiscSelection,
}: Readonly<LaunchboxDiscsSectionProps>) {
  const { t } = useTranslation("game_details");
  const [portToUninstall, setPortToUninstall] = useState<
    NonNullable<LibraryGame["discs"]>[number] | null
  >(null);
  const hasDiscs = discs && discs.length > 0;
  const executableIcons = useFileIcons(
    (discs ?? []).filter((disc) => disc.isExecutable).map((disc) => disc.path)
  );

  return (
    <SettingsSection
      className="game-launch-settings-tab__section"
      title={t("discs_section_title")}
      description={t("discs_section_description")}
    >
      <div className="game-launch-settings-tab__section-content">
        {hasDiscs && selectedDisc ? (
          <DropdownSelect
            focusId={GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID}
            ariaLabel={t("discs_section_title")}
            value={selectedDisc.path}
            options={discs.map((disc) => {
              const region = getDiscRegion(disc);

              const executableIcon = executableIcons[disc.path];
              let icon: ReactNode = <Disc3 size={20} />;
              if (disc.isExecutable) {
                icon = executableIcon ? (
                  <img src={executableIcon} alt="" />
                ) : (
                  <FileIcon size={20} />
                );
              } else if (region) {
                icon = (
                  <img
                    src={getSkuRegionFlag(region)}
                    alt={REGION_LABELS[region]}
                    title={REGION_LABELS[region]}
                  />
                );
              }

              return {
                value: disc.path,
                label: getClassicsDiscLabel(disc),
                description: disc.fileName,
                icon,
              };
            })}
            onValueChange={(value) => {
              void onSelectDisc(value);
            }}
          />
        ) : (
          <>
            <div className="game-launch-settings-tab__exec-path-button game-launch-settings-tab__exec-path-button--placeholder game-launch-settings-tab__exec-path-button--static">
              {t("no_discs_found")}
            </div>

            <HorizontalFocusGroup className="game-launch-settings-tab__actions game-launch-settings-tab__actions--thirds">
              <Button
                focusId={GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID}
                variant="primary"
                icon={<Disc3 size={20} />}
                onClick={() => onAddDiscFile()}
              >
                {t("add_disc")}
              </Button>

              <Button
                focusId={GAME_LAUNCH_SETTINGS_EMPTY_ADD_EXECUTABLE_ID}
                variant="secondary"
                icon={<FileIcon size={20} />}
                onClick={() => onAddExecutableFile()}
              >
                {t("add_executable_option")}
              </Button>
            </HorizontalFocusGroup>
          </>
        )}

        {hasDiscs ? (
          <HorizontalFocusGroup className="game-launch-settings-tab__actions game-launch-settings-tab__actions--thirds">
            <Button
              focusId={GAME_LAUNCH_SETTINGS_ADD_DISC_FILE_ID}
              variant="secondary"
              icon={<Disc3 size={20} />}
              onClick={() => onAddDiscFile()}
            >
              {t("add_disc")}
            </Button>

            <Button
              focusId={GAME_LAUNCH_SETTINGS_ADD_DISC_EXECUTABLE_ID}
              variant="secondary"
              icon={<FileIcon size={20} />}
              onClick={() => onAddExecutableFile()}
            >
              {t("add_executable_option")}
            </Button>
          </HorizontalFocusGroup>
        ) : null}

        {hasDiscs ? (
          <HorizontalFocusGroup className="game-launch-settings-tab__actions game-launch-settings-tab__actions--thirds">
            {selectedDisc ? (
              <Button
                variant="danger"
                icon={<Trash size={16} />}
                onClick={() => {
                  if (selectedDisc.recompilationSlug) {
                    setPortToUninstall(selectedDisc);
                    return;
                  }
                  void onRemoveSelectedDisc();
                }}
              >
                {t("remove_selected_disc")}
              </Button>
            ) : null}

            <Button
              variant="danger"
              icon={<Trash size={16} />}
              onClick={() => {
                void onRemoveAllDiscs();
              }}
            >
              {t("remove_all_discs")}
            </Button>
          </HorizontalFocusGroup>
        ) : null}

        {discs && discs.length > 1 ? (
          <Checkbox
            block
            focusId={GAME_LAUNCH_SETTINGS_DONT_ASK_DISC_ID}
            label={t("dont_ask_disc_again")}
            checked={Boolean(dontAskDiscSelection)}
            onChange={(checked) => {
              void onToggleDontAskDiscSelection(checked);
            }}
          />
        ) : null}
      </div>

      <ConfirmationModal
        visible={portToUninstall !== null}
        title={t("uninstall_title", {
          ns: "recompilation",
          name: portToUninstall?.label,
        })}
        description={t("uninstall_description", { ns: "recompilation" })}
        confirmLabel={t("uninstall", { ns: "recompilation" })}
        cancelLabel={t("cancel", { ns: "recompilation" })}
        danger
        onClose={() => setPortToUninstall(null)}
        onConfirm={async () => {
          const slug = portToUninstall?.recompilationSlug;
          setPortToUninstall(null);
          if (slug) await onUninstallPort(slug);
        }}
      />
    </SettingsSection>
  );
}

export interface ExecutableSectionProps {
  executablePath: LibraryGame["executablePath"];
  onOpenExecPicker: () => void;
  onClearExecutablePath: () => Promise<void>;
}
