import { registerEvent } from "../register-event";
import { downloadSourcesSublevel } from "@main/level";
import { matchLocalJsonSourcesForGame } from "@main/services/download-sources/local-json-repack-matcher";

const getLocalJsonRepacksForGame = async (
  _event: Electron.IpcMainInvokeEvent,
  gameTitle: string
) => {
  if (!gameTitle?.trim()) return [];
  const sources = await downloadSourcesSublevel.values().all();
  return matchLocalJsonSourcesForGame(sources, gameTitle);
};

registerEvent("getLocalJsonRepacksForGame", getLocalJsonRepacksForGame);
