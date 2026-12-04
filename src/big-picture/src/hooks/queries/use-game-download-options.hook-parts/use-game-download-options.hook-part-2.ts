import type { DownloadSource, Game, GameRepack } from "@types";
import { applyHosterAvailability, fetchHosterAvailability, filterDownloadableRepacks } from "@shared";
import { orderBy } from "lodash-es";
import { resetDownloadOptionsState, startRemoteDownloadOptionsLoading, applyIfNotCancelled, setDownloadOptionsSuccessState, setNoDownloadOptionsState, setNoConfiguredSourcesState } from "./use-game-download-options.hook-part-1";
import type { DownloadStateSetters, DownloadOptionsEmptyStateReason } from "./use-game-download-options.hook-part-1";

export async function fetchDownloadOptions(
  game: Pick<Game, "objectId" | "shop"> & {
    title?: string;
    switchTitleId?: string;
  },
  signal: { cancelled: boolean },
  setters: DownloadStateSetters,
  _knownGameSourcesEmptyStateReason: DownloadOptionsEmptyStateReason | null,
  multipartHosterDownloads: boolean
) {
  resetDownloadOptionsState(signal, setters);

  const isSwitchShop = game.shop === "switch1" || game.shop === "switch2";
  if (isSwitchShop) {
    startRemoteDownloadOptionsLoading(signal, setters);
    try {
      const electronApi = globalThis.window.electron as unknown as {
        leveldb: typeof globalThis.window.electron.leveldb;
        nxResolveGameStreams?: (
          tid: string
        ) => Promise<
          Array<{
            titleId: string;
            gameTitle: string;
            matchedVersion: string;
            downloadURL: string;
            isTorrent: boolean;
            fileSizeFormatted: string;
            sourceId: string;
            sourceName: string;
          }>
        >;
        nxResolveLiveGameStreams?: (
          tid: string,
          title: string,
          gen: "switch1" | "switch2"
        ) => Promise<
          Array<{
            titleId: string;
            gameTitle: string;
            matchedVersion: string;
            downloadURL: string;
            isTorrent: boolean;
            fileSizeFormatted: string;
            sourceId: string;
            sourceName: string;
          }>
        >;
      };

      const sources = (await electronApi.leveldb
        .values("downloadSources")
        .catch(() => [])) as DownloadSource[];
      applyIfNotCancelled(signal, () => {
        setters.setLocalDownloadSources(orderBy(sources, "createdAt", "desc"));
      });

      const tid = game.switchTitleId || game.objectId;
      const gen = game.shop === "switch2" ? "switch2" : "switch1";
      const title = game.title?.trim() || tid;

      const mapStreamsToRepacks = (
        streams: Array<{
          titleId: string;
          gameTitle: string;
          matchedVersion: string;
          downloadURL: string;
          isTorrent: boolean;
          fileSizeFormatted: string;
          sourceId: string;
          sourceName: string;
        }>
      ): GameRepack[] =>
        streams.map((stream, index) => ({
          id: `switch:${stream.sourceId}:${index}`,
          title: stream.matchedVersion
            ? `${stream.gameTitle} (${stream.matchedVersion})`
            : stream.gameTitle,
          uris: [stream.downloadURL],
          unavailableUris: [],
          fileSize: stream.fileSizeFormatted || "N/A",
          uploadDate: new Date().toISOString(),
          repacker: stream.sourceName,
          downloadSourceId: stream.sourceId,
          downloadSourceName: stream.sourceName,
          createdAt: new Date().toISOString(),
        }));

      const cached =
        (await electronApi.nxResolveGameStreams?.(tid).catch(() => [])) ?? [];
      if (cached.length > 0) {
        setDownloadOptionsSuccessState(
          signal,
          setters,
          mapStreamsToRepacks(cached)
        );
      }

      const live =
        (await electronApi.nxResolveLiveGameStreams
          ?.(tid, title, gen)
          .catch(() => [])) ?? [];
      const finalStreams = live.length > 0 ? live : cached;
      setDownloadOptionsSuccessState(
        signal,
        setters,
        mapStreamsToRepacks(finalStreams)
      );
    } catch {
      setNoDownloadOptionsState(signal, setters);
    }
    return;
  }

  if (game.shop === "pc_port") {
    startRemoteDownloadOptionsLoading(signal, setters);
    try {
      const electronApi = globalThis.window.electron as unknown as {
        getPcPortRepacksForGame?: (
          title: string,
          objectId?: string
        ) => Promise<GameRepack[]>;
      };
      const repacks =
        (await electronApi
          .getPcPortRepacksForGame?.(game.title || "", game.objectId)
          .catch(() => [])) ?? [];
      setDownloadOptionsSuccessState(signal, setters, repacks);
    } catch {
      setNoDownloadOptionsState(signal, setters);
    }
    return;
  }

  let sortedSources: DownloadSource[] = [];

  try {
    const sources = (await globalThis.window.electron.leveldb.values(
      "downloadSources"
    )) as DownloadSource[];
    sortedSources = orderBy(sources, "createdAt", "desc");

    applyIfNotCancelled(signal, () => {
      setters.setLocalDownloadSources(sortedSources);
    });
  } catch {
    setNoConfiguredSourcesState(signal, setters);
    return;
  }

  if (sortedSources.length === 0) {
    setNoConfiguredSourcesState(signal, setters);
    return;
  }

  startRemoteDownloadOptionsLoading(signal, setters);

  try {
    const gameTitle = game.title?.trim() ?? "";
    const hasSkidrowSource = sortedSources.some(
      (source) =>
        source.isEnabled !== false &&
        (source.url?.toLowerCase().includes("skidrowcodex") ||
          source.name?.toLowerCase().includes("skidrowcodex"))
    );
    const hasAnkerSource = sortedSources.some(
      (source) =>
        source.isEnabled !== false &&
        (source.url?.toLowerCase().includes("ankergames.net") ||
          source.name?.toLowerCase().includes("ankergames"))
    );
    const remoteSourceIds = sortedSources
      .filter(
        (source) =>
          source.sourceKind !== "switch" &&
          !source.id.startsWith("hydra_") &&
          !source.url?.toLowerCase().includes("skidrowcodex") &&
          !source.url?.toLowerCase().includes("ankergames.net")
      )
      .map((source) => source.id);

    const endpoint = `/games/${game.shop}/${game.objectId}/download-sources`;
    const electronApi = globalThis.window.electron as unknown as {
      hydraApi: typeof globalThis.window.electron.hydraApi;
      getLocalJsonRepacksForGame?: (title: string) => Promise<GameRepack[]>;
      getSkidrowRepacksForGame?: (
        title: string,
        objectId?: string,
        shop?: string
      ) => Promise<GameRepack[]>;
      getAnkerGamesRepacksForGame?: (title: string) => Promise<GameRepack[]>;
    };

    const [
      remoteDownloads,
      localJsonDownloads,
      skidrowDownloads,
      ankerDownloads,
    ] = await Promise.all([
      remoteSourceIds.length > 0
        ? electronApi.hydraApi
            .get<GameRepack[]>(endpoint, {
              params: {
                take: 100,
                skip: 0,
                downloadSourceIds: remoteSourceIds,
              },
              needsAuth: false,
            })
            .catch(() => [] as GameRepack[])
        : Promise.resolve([] as GameRepack[]),
      remoteSourceIds.length > 0 &&
      gameTitle &&
      electronApi.getLocalJsonRepacksForGame
        ? electronApi
            .getLocalJsonRepacksForGame(gameTitle)
            .catch(() => [] as GameRepack[])
        : Promise.resolve([] as GameRepack[]),
      hasSkidrowSource && gameTitle && electronApi.getSkidrowRepacksForGame
        ? electronApi
            .getSkidrowRepacksForGame(gameTitle, game.objectId, game.shop)
            .catch(() => [] as GameRepack[])
        : Promise.resolve([] as GameRepack[]),
      hasAnkerSource && gameTitle && electronApi.getAnkerGamesRepacksForGame
        ? electronApi
            .getAnkerGamesRepacksForGame(gameTitle)
            .catch(() => [] as GameRepack[])
        : Promise.resolve([] as GameRepack[]),
    ]);

    const mergedRemoteAndLocal: GameRepack[] = Array.isArray(remoteDownloads)
      ? [...remoteDownloads]
      : [];
    const seenKeys = new Set(
      mergedRemoteAndLocal.map(
        (r) => `${r.downloadSourceName}::${r.title.toLowerCase()}`
      )
    );
    for (const item of localJsonDownloads) {
      const key = `${item.downloadSourceName}::${item.title.toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        mergedRemoteAndLocal.push(item);
      }
    }

    const filteredRemoteAndLocal = filterDownloadableRepacks(
      mergedRemoteAndLocal,
      multipartHosterDownloads
    );
    const options = [
      ...filteredRemoteAndLocal,
      ...skidrowDownloads,
      ...ankerDownloads,
    ];

    setDownloadOptionsSuccessState(signal, setters, options);

    if (signal.cancelled || options.length === 0) {
      return;
    }

    const results = await fetchHosterAvailability(options, (url, data) =>
      globalThis.window.electron.hydraApi.post(url, { data, needsAuth: false })
    );

    if (results.length === 0) return;

    applyIfNotCancelled(signal, () => {
      setters.setDownloadOptions(applyHosterAvailability(options, results));
    });
  } catch {
    setNoDownloadOptionsState(signal, setters);
  }
}
