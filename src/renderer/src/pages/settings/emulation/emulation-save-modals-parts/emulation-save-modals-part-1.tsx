import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, GuideLink, Modal } from "@renderer/components";
import { useToast } from "@renderer/hooks";
import type { EmulationCloudSave, EmulationSavePlatform, MemcardFormatState, MemcardRestoreTarget } from "@types";
import { getRestoreModalCopyKeys } from "../emulation-save-modal-copy";

export const PICK_FILTERS: Record<
  Extract<EmulationSavePlatform, "ps1" | "ps2">,
  { name: string; extensions: string[] }
> = {
  ps1: {
    name: "PS1 Memory Card",
    extensions: ["mcd", "mcr", "mc", "gme", "vgs", "vmp"],
  },
  ps2: { name: "PS2 Memory Card", extensions: ["ps2", "mcd", "mc2"] },
};

export const formatBytes = (bytes: number): string => {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(value >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
};

export const basename = (p: string): string => p.split(/[\\/]/).pop() ?? p;

export const formatDate = (iso: string | null): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
};

export interface RestoreModalProps {
  save: EmulationCloudSave | null;
  platform: EmulationSavePlatform;
  onClose: () => void;
  onRestored: () => void;
}

export function RestoreModal({
  save,
  platform,
  onClose,
  onRestored,
}: Readonly<RestoreModalProps>) {
  const { t } = useTranslation("settings");
  const { showSuccessToast, showErrorToast } = useToast();
  const [targets, setTargets] = useState<MemcardRestoreTarget[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedFormat, setSelectedFormat] =
    useState<MemcardFormatState | null>(null);
  const [busy, setBusy] = useState(false);
  const isMemoryCardPlatform = platform === "ps1" || platform === "ps2";
  const copyKeys = getRestoreModalCopyKeys(platform);
  const description =
    platform === "wii" ? (
      <GuideLink article="wii-saves" title={t("wii_saves_guide")}>
        {t(copyKeys.description)}
      </GuideLink>
    ) : (
      t(copyKeys.description)
    );

  useEffect(() => {
    if (!save) return;
    let cancelled = false;
    setSelected(null);
    window.electron
      .getMemcardRestoreTargets(platform, save.metadata)
      .then((found) => {
        if (cancelled) return;
        setTargets(found);
        setSelected(found[0]?.cardFilePath ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [save, platform]);

  useEffect(() => {
    if (!selected) {
      setSelectedFormat(null);
      return;
    }
    if (!isMemoryCardPlatform) {
      setSelectedFormat("formatted");
      return;
    }
    let cancelled = false;
    setSelectedFormat(null);
    window.electron
      .inspectMemcard(platform, selected)
      .then((state) => {
        if (!cancelled) setSelectedFormat(state);
      })
      .catch(() => {
        if (!cancelled) setSelectedFormat("unreadable");
      });
    return () => {
      cancelled = true;
    };
  }, [selected, isMemoryCardPlatform, platform]);

  const unformattedKey =
    platform === "ps2"
      ? "cloud_restore_unformatted_ps2"
      : "cloud_restore_unformatted";
  const handlePickFile = useCallback(async () => {
    if (!isMemoryCardPlatform) return;
    const filter = platform === "ps2" ? PICK_FILTERS.ps2 : PICK_FILTERS.ps1;
    const result = await window.electron.showOpenDialog({
      properties: ["openFile"],
      filters: [filter],
    });
    if (result.canceled || result.filePaths.length === 0) return;
    const chosen = result.filePaths[0];
    setTargets((prev) =>
      prev.some((tg) => tg.cardFilePath === chosen)
        ? prev
        : [...prev, { cardFilePath: chosen, cardLabel: basename(chosen) }]
    );
    setSelected(chosen);
  }, [isMemoryCardPlatform, platform]);

  const handleRestore = useCallback(async () => {
    if (!save || !selected) return;
    setBusy(true);
    try {
      const res = await window.electron.restoreEmulationSave(
        platform,
        save.id,
        selected,
        save.metadata,
        save.fileName
      );
      if (res.ok) {
        showSuccessToast(
          t(
            res.reason === "manual-import-required"
              ? "cloud_restore_wii_downloaded"
              : "cloud_restore_success"
          )
        );
        onRestored();
        onClose();
      } else {
        showErrorToast(
          t(
            res.reason === "unformatted"
              ? unformattedKey
              : "cloud_restore_failed"
          )
        );
      }
    } finally {
      setBusy(false);
    }
  }, [
    save,
    selected,
    platform,
    unformattedKey,
    showSuccessToast,
    showErrorToast,
    t,
    onRestored,
    onClose,
  ]);

  return (
    <Modal
      visible={save !== null}
      title={t(copyKeys.title)}
      description={description}
      onClose={onClose}
    >
      <div className="emu-save-modal__restore">
        <ul className="emu-save-modal__targets">
          {targets.map((target) => (
            <li key={target.cardFilePath}>
              <button
                type="button"
                className={`emu-save-modal__target${
                  selected === target.cardFilePath
                    ? " emu-save-modal__target--selected"
                    : ""
                }`}
                onClick={() => setSelected(target.cardFilePath)}
              >
                <span className="emu-save-modal__target-name">
                  {target.cardLabel}
                </span>
                <span className="emu-save-modal__target-path">
                  {target.cardFilePath}
                </span>
              </button>
            </li>
          ))}
          {targets.length === 0 && (
            <li className="emu-save-modal__empty">
              {t(
                isMemoryCardPlatform
                  ? "cloud_restore_no_cards"
                  : "cloud_restore_no_destination"
              )}
            </li>
          )}
        </ul>

        {selectedFormat === "unformatted" && (
          <p className="emu-save-modal__hint">{t(unformattedKey)}</p>
        )}

        <div className="emu-save-modal__actions">
          {isMemoryCardPlatform && (
            <Button theme="outline" onClick={handlePickFile} disabled={busy}>
              {t("cloud_restore_pick_file")}
            </Button>
          )}
          <Button
            theme="primary"
            onClick={handleRestore}
            disabled={
              busy ||
              !selected ||
              !selectedFormat ||
              selectedFormat === "unformatted"
            }
          >
            {busy ? t("cloud_restoring") : t(copyKeys.confirm)}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
