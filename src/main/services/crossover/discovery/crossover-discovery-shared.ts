export interface BottleGameCandidate {
  title: string;
  executablePath: string;
  bottleName: string;
}

export const IGNORE_EXECUTABLES = new Set([
  "unins000.exe",
  "uninstall.exe",
  "unitycrashhandler64.exe",
  "unitycrashhandler32.exe",
  "dxsetup.exe",
  "vc_redist.x64.exe",
  "vc_redist.x86.exe",
  "ueprereqsetup_x64.exe",
  "ue4prereqsetup_x64.exe",
  "createdump.exe",
  "pwsh.exe",
  "iexplore.exe",
  "wmplayer.exe",
  "wordpad.exe",
  "steamservice.exe",
  "steamcmd.exe",
  "steamerrorreporter.exe",
  "steamerrorreporter64.exe",
  "gameoverlayui.exe",
  "gameoverlayui64.exe",
  "streaming_client.exe",
  "steam.exe",
  "steamwebhelper.exe",
  "uplaywebcore.exe",
  "elevate.exe",
]);

export const normalizeBottleMatchTitle = (rawTitle: string): string =>
  rawTitle
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .replace(
      /\b(DODI-Repacks|DODI|FitGirl|SKIDROW|TENOKE|RUNE|FLT|Razor1911|CODEX|RELOADED|GOG|Repack|Portable|Build|Update|v?\d+(\.\d+)+)\b/gi,
      " "
    )
    .replace(/['’]s\b/gi, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const matchesLibraryGameTitle = (
  candidateTitle: string,
  libraryTitle: string
): boolean => {
  const a = normalizeBottleMatchTitle(candidateTitle);
  const b = normalizeBottleMatchTitle(libraryTitle);
  if (!a || !b) return false;
  if (a === b) return true;

  const tokensA = a.split(" ").filter((t) => t.length >= 2);
  const tokensB = b.split(" ").filter((t) => t.length >= 2);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let shared = 0;
  for (const token of setA) {
    if (setB.has(token)) shared++;
  }

  const coverageA = shared / setA.size;
  const coverageB = shared / setB.size;
  return coverageA >= 0.8 && coverageB >= 0.8;
};
