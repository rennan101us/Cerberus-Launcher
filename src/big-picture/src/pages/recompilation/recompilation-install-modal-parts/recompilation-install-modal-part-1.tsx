import { useRef } from "react";
import cn from "classnames";
import { CheckIcon, ChevronRightIcon } from "@primer/octicons-react";
import type { RecompilationDetails, RecompilationReleaseAsset } from "@types";
import { InstallProgressBar, type InstallProgressLike } from "@renderer/components/setup-modal/install-progress-bar";
import { type RecompilationInstall } from "../use-recompilation-install";
import type { RecompilationRom } from "../use-recompilation-rom";

export type InstallStep =
  | "location"
  | "rom"
  | "sources"
  | "update"
  | "prepare"
  | "done";

export const PREPARE_STEP_KEYS: Record<string, string> = {
  "Disc image": "prepare_step_disc",
  "Game data": "prepare_step_data",
  "Self-test": "prepare_step_test",
  "European languages": "prepare_step_languages",
  Validate: "prepare_step_disc",
  Recompile: "prepare_step_data",
  Compile: "prepare_step_data",
  Game: "prepare_step_data",
  Done: "prepare_step_data",
};

export const ROM_DOWNLOAD_START_TIMEOUT_MS = 10_000;

export interface RecompilationInstallModalProps {
  visible: boolean;
  details: RecompilationDetails;
  installAsset: RecompilationReleaseAsset | null;
  install: RecompilationInstall;
  rom: RecompilationRom;
  openOnUpdate?: boolean;
  onClose: () => void;
}

export const fileName = (filePath: string) => filePath.split(/[\\/]/).pop() ?? "";

export const folderOf = (filePath: string) =>
  filePath.slice(
    0,
    Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"))
  );

export const toBarProgress = (progress?: InstallProgressLike) => {
  if (!progress) return undefined;
  if (progress.phase === "extracting") return { phase: "extracting" };
  if (!progress.total) return { phase: "downloading", loaded: 0, total: 1 };
  return { ...progress, phase: "downloading" };
};

export function StatusLine({
  label,
  detail,
  progress,
  isDone = false,
}: Readonly<{
  label: string;
  detail?: string;
  progress?: InstallProgressLike;
  isDone?: boolean;
}>) {
  const barProgress = toBarProgress(progress);
  const lastProgress = useRef(barProgress);
  if (barProgress) lastProgress.current = barProgress;
  const shownProgress = barProgress ?? lastProgress.current;

  return (
    <div className="recompilation-install__status">
      <div className="setup-modal__progress-meta">
        <span className="setup-modal__progress-status recompilation-install__status-label">
          {isDone ? (
            <span className="recompilation-install__status-check">
              <CheckIcon size={12} />
            </span>
          ) : (
            <span className="recompilation-install__status-spinner" />
          )}
          {label}
        </span>
        {detail && <span>{detail}</span>}
      </div>
      <div
        className={cn("recompilation-install__status-progress", {
          "recompilation-install__status-progress--open": Boolean(progress),
        })}
      >
        <div>
          {shownProgress && <InstallProgressBar progress={shownProgress} />}
        </div>
      </div>
    </div>
  );
}

export function ChoiceRow({
  title,
  info,
  onClick,
}: Readonly<{ title: string; info: string; onClick: () => void }>) {
  return (
    <button
      type="button"
      className="recompilation-install__choice"
      onClick={onClick}
    >
      <span className="recompilation-install__choice-text">
        <span className="recompilation-install__choice-title">{title}</span>
        <span className="recompilation-install__choice-info">{info}</span>
      </span>
      <ChevronRightIcon className="recompilation-install__chevron" />
    </button>
  );
}
