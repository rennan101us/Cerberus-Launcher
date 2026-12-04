import type { MusicTrack } from "../../../../types/ipc/music.ipc.types";

export type LibraryTrackSortId = "recent" | "title" | "artist" | "album";

function compareText(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

export function sortLibraryTracks(
  tracks: readonly MusicTrack[],
  sort: LibraryTrackSortId
): MusicTrack[] {
  const list = [...tracks];
  if (sort === "album") {
    return list.sort(
      (a, b) =>
        compareText(a.album ?? "", b.album ?? "") ||
        compareText(a.title, b.title)
    );
  }
  if (sort === "artist") {
    return list.sort(
      (a, b) => compareText(a.artist, b.artist) || compareText(a.title, b.title)
    );
  }
  if (sort === "title") {
    return list.sort((a, b) => compareText(a.title, b.title));
  }
  // Tracks saved before timestamps were added retain their original order.
  return list.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}
