import { useEffect, useState } from "react";
import { IS_DESKTOP } from "../../../constants";
import type { DownloadSource, Game, GameRepack } from "@types";
import { Feature, useFeature } from "../../use-feature.hook";
import { getKnownGameSourcesEmptyStateReason } from "./use-game-download-options.hook-part-1";
import { fetchDownloadOptions } from "./use-game-download-options.hook-part-2";
import type { DownloadOptionsEmptyStateReason } from "./use-game-download-options.hook-part-1";

export function useGameDownloadOptions(
  game: Pick<Game, "objectId" | "shop"> & {
    title?: string;
    switchTitleId?: string;
    downloadSources?: string[];
  },
  visible: boolean
) {
  const shouldLoadDownloadOptions =
    visible && IS_DESKTOP && game.shop !== "custom";
  const { isFeatureEnabled } = useFeature();
  const multipartHosterDownloads = isFeatureEnabled(
    Feature.MultipartHosterDownloads
  );
  const knownGameSourcesEmptyStateReason = getKnownGameSourcesEmptyStateReason(
    game.downloadSources
  );
  const downloadSourcesDependencyKey = Array.isArray(game.downloadSources)
    ? game.downloadSources.join("|")
    : "__unknown__";
  const [downloadOptions, setDownloadOptions] = useState<GameRepack[]>([]);
  const [localDownloadSources, setLocalDownloadSources] = useState<
    DownloadSource[]
  >([]);
  const [isCheckingSources, setIsCheckingSources] = useState(
    shouldLoadDownloadOptions
  );
  const [isLoading, setIsLoading] = useState(shouldLoadDownloadOptions);
  const [emptyStateReason, setEmptyStateReason] =
    useState<DownloadOptionsEmptyStateReason | null>(null);

  useEffect(() => {
    if (!shouldLoadDownloadOptions) {
      setDownloadOptions([]);
      setLocalDownloadSources([]);
      setIsCheckingSources(false);
      setIsLoading(false);
      setEmptyStateReason(null);
      return;
    }

    const signal = { cancelled: false };

    void fetchDownloadOptions(
      game,
      signal,
      {
        setDownloadOptions,
        setLocalDownloadSources,
        setIsCheckingSources,
        setIsLoading,
        setEmptyStateReason,
      },
      knownGameSourcesEmptyStateReason,
      multipartHosterDownloads
    );

    return () => {
      signal.cancelled = true;
    };
  }, [
    downloadSourcesDependencyKey,
    game.objectId,
    game.shop,
    game.title,
    knownGameSourcesEmptyStateReason,
    multipartHosterDownloads,
    shouldLoadDownloadOptions,
  ]);

  return {
    downloadOptions,
    localDownloadSources,
    isCheckingSources,
    isLoading,
    emptyStateReason,
  };
}
