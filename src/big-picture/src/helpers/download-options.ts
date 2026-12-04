import { parseBytes } from "@shared";
import type { GameRepack } from "@types";

export type DownloadOptionsSortBy =
  | "newest"
  | "oldest"
  | "largest"
  | "smallest";

function compareNullableNumbers(
  leftValue: number | null,
  rightValue: number | null,
  direction: "asc" | "desc"
) {
  if (leftValue == null && rightValue == null) return 0;
  if (leftValue == null) return 1;
  if (rightValue == null) return -1;

  return direction === "desc" ? rightValue - leftValue : leftValue - rightValue;
}

function getDownloadOptionTimestamp(option: GameRepack) {
  const value = option.uploadDate ?? option.createdAt;

  if (!value) return null;

  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function getDownloadOptionSize(option: GameRepack) {
  return parseBytes(option.fileSize);
}

export function getOfficialStorePriority(nameOrId?: string | null): number {
  const normalized = (nameOrId ?? "").trim().toLowerCase();
  if (!normalized) return 3;
  if (normalized === "steam" || normalized.includes("steam")) return 0;
  if (normalized === "epic" || normalized.includes("epic")) return 1;
  if (normalized === "gog" || normalized.includes("gog")) return 2;
  return 3;
}

export function sortDownloadOptions(
  options: GameRepack[],
  sortBy: DownloadOptionsSortBy
) {
  const sortedOptions = [...options];

  const compareByStorePriority = (
    leftOption: GameRepack,
    rightOption: GameRepack
  ) =>
    getOfficialStorePriority(
      (leftOption as { repacker?: string }).repacker ?? leftOption.title
    ) -
    getOfficialStorePriority(
      (rightOption as { repacker?: string }).repacker ?? rightOption.title
    );

  switch (sortBy) {
    case "newest":
      return sortedOptions.sort(
        (leftOption, rightOption) =>
          compareByStorePriority(leftOption, rightOption) ||
          compareNullableNumbers(
            getDownloadOptionTimestamp(leftOption),
            getDownloadOptionTimestamp(rightOption),
            "desc"
          )
      );
    case "oldest":
      return sortedOptions.sort(
        (leftOption, rightOption) =>
          compareByStorePriority(leftOption, rightOption) ||
          compareNullableNumbers(
            getDownloadOptionTimestamp(leftOption),
            getDownloadOptionTimestamp(rightOption),
            "asc"
          )
      );
    case "largest":
      return sortedOptions.sort(
        (leftOption, rightOption) =>
          compareByStorePriority(leftOption, rightOption) ||
          compareNullableNumbers(
            getDownloadOptionSize(leftOption),
            getDownloadOptionSize(rightOption),
            "desc"
          )
      );
    case "smallest":
      return sortedOptions.sort(
        (leftOption, rightOption) =>
          compareByStorePriority(leftOption, rightOption) ||
          compareNullableNumbers(
            getDownloadOptionSize(leftOption),
            getDownloadOptionSize(rightOption),
            "asc"
          )
      );
  }
}
