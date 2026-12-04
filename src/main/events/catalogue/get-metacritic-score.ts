import { registerEvent } from "../register-event";
import { MetacriticService } from "@main/services/metacritic-service";
import type { SteamMetacritic } from "@types";

registerEvent(
  "getMetacriticScore",
  async (
    _event,
    gameTitle: string,
    releaseDate?: string | null
  ): Promise<SteamMetacritic | null> => {
    return MetacriticService.getScore(gameTitle, releaseDate);
  }
);
