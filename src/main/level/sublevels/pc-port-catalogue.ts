import type { PcPortCatalogueItem } from "@types";
import { db } from "../level";
import { levelKeys } from "./keys";

export const pcPortCatalogueSublevel = db.sublevel<string, PcPortCatalogueItem>(
  levelKeys.pcPortCatalogue,
  {
    valueEncoding: "json",
  }
);
