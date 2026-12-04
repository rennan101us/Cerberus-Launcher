import path from "node:path";
import type { GameShop, Ps4PkgAccept, Ps4PkgResult } from "@types";
import { publishExtractionCompleteNotification } from "@main/services/notifications";
import { installPs4Pkg, Ps4PkgError, readPs4FolderParam } from "@main/services/ps4-pkg";
import { registerEvent } from "../../register-event";
import { cancelPs4PkgJob, formatPs4Version, runPs4PkgJob } from "../ps4-pkg-job";
import { getSelectedPkgDisc, readUsablePkg, isGameFolder, linkExtractedDisc, getPs4Game, hasPs4GameFolder, checkPs4Pkg, applyPs4Update } from "./ps4-pkg-actions-part-1";

export const extractPs4GamePkg = async (
  shop: GameShop,
  objectId: string,
  pkgPath?: string | null
): Promise<Ps4PkgResult> => {
  const source = pkgPath ?? (await getSelectedPkgDisc(shop, objectId));
  if (!source) return { ok: false, reason: "unsupported" };

  return runPs4PkgJob(
    shop,
    objectId,
    "extract",
    {},
    async (signal, onProgress) => {
      const info = await readUsablePkg(source);
      if (!info || info.kind !== "game") {
        throw new Ps4PkgError("unsupported_pkg", "Not a game PKG");
      }

      const folder = path.join(path.dirname(source), info.titleId);
      const folderTitleId = isGameFolder(folder)
        ? await readPs4FolderParam(folder, "TITLE_ID")
        : null;
      const alreadyExtracted =
        folderTitleId?.replace(/\W/g, "").toUpperCase() === info.titleId;

      if (!alreadyExtracted) {
        onProgress(0);
        await installPs4Pkg({ pkgPath: source, signal, onProgress });
      }
      onProgress(1);

      await linkExtractedDisc(shop, objectId, source, folder, info.titleId);

      const game = await getPs4Game(shop, objectId);
      if (game) void publishExtractionCompleteNotification(game);
      return { version: formatPs4Version(info.appVersion) };
    }
  );
};

registerEvent(
  "hasPs4GameFolder",
  (_event: Electron.IpcMainInvokeEvent, shop: GameShop, objectId: string) =>
    hasPs4GameFolder(shop, objectId)
);

registerEvent(
  "checkPs4Pkg",
  (
    _event: Electron.IpcMainInvokeEvent,
    shop: GameShop,
    objectId: string,
    pkgPath: string,
    accept: Ps4PkgAccept
  ) => checkPs4Pkg(shop, objectId, pkgPath, accept)
);

registerEvent(
  "applyPs4Update",
  (
    _event: Electron.IpcMainInvokeEvent,
    shop: GameShop,
    objectId: string,
    pkgPath: string
  ) => applyPs4Update(shop, objectId, pkgPath)
);

registerEvent(
  "extractPs4GamePkg",
  (
    _event: Electron.IpcMainInvokeEvent,
    shop: GameShop,
    objectId: string,
    pkgPath?: string | null
  ) => extractPs4GamePkg(shop, objectId, pkgPath)
);

registerEvent("cancelPs4PkgJob", () => cancelPs4PkgJob());
