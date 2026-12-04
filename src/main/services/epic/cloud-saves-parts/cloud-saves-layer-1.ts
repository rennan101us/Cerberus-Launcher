import path from "node:path";
import { app } from "electron";
import type { EpicCloudSaveState, EpicInstallation } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { updateGameRecord } from "../../game-record-updater";
import { isGameRunning } from "../../game-running-state";
import { Wine } from "../../wine";
import { getEpicLinuxPrefixGeneration, resolveEpicLinuxPrefixPath } from "../linux-runtime";
import { linuxEpicSaveVariables } from "../cloud-save-linux-path.js";
import type { EpicOwnedGame, EpicInstalledGame } from "../installation";
import { readManagedJson, writeManagedJson } from "../installation";
import { epicOwnerMatches } from "../legendary-managed-runtime";
import { isRecord } from "../auth-protocol.js";
import { EpicSaveFailure } from "../cloud-save-protocol.js";
import type { EpicCloudSaveDependencies, EpicSaveSession, EpicPostExitTask } from "./cloud-saves-shared";

export class EpicCloudSaveServiceLayer1 {
  protected readonly states = new Map<string, EpicCloudSaveState>();

  protected readonly operations = new Map<string, Promise<EpicCloudSaveState>>();

  protected readonly postExits = new Map<string, EpicPostExitTask>();

  protected readonly controllers = new Set<AbortController>();

  protected readonly captures = new Set<Promise<EpicSaveSession>>();

  protected readonly sessions = new Map<string, EpicSaveSession>();

  protected readonly launching = new Set<string>();

  protected generation = 0;

  constructor(protected readonly dependencies: EpicCloudSaveDependencies) {}

  protected assertCurrent(session: EpicSaveSession, signal?: AbortSignal) {
    if (session.generation !== this.generation)
      throw new EpicSaveFailure("operation-cancelled");
    this.dependencies.runtime.assertCurrent(session.target, signal);
  }

  assertSessionCurrent(session: EpicSaveSession) {
    this.assertCurrent(session);
  }

  protected async assertPrefixCurrent(session: EpicSaveSession) {
    if (!session.winePrefixPath) return;
    const game = await gamesSublevel.get(
      levelKeys.game("epic", session.objectId)
    );
    if (
      !game ||
      !session.prefixGeneration ||
      (await getEpicLinuxPrefixGeneration(session.winePrefixPath)) !==
        session.prefixGeneration ||
      (await resolveEpicLinuxPrefixPath(
        game,
        session.target.owner,
        session.target.artifactId
      )) !== session.winePrefixPath
    )
      throw new EpicSaveFailure("compatibility-prefix-invalid");
    this.assertCurrent(session);
  }

  protected async assertStopped(session: EpicSaveSession) {
    this.assertCurrent(session);
    await this.assertPrefixCurrent(session);
    const games = await gamesSublevel.values().all();
    const selected = games.find(
      (game) => game.shop === "epic" && game.objectId === session.objectId
    );
    if (
      games.some(
        (game) =>
          !game.isDeleted &&
          (isGameRunning(game.objectId, game.shop) ||
            (game.shop === "epic" && this.sessions.has(game.objectId))) &&
          ((game.shop === "epic" && game.objectId === session.objectId) ||
            (selected?.canonicalId &&
              game.canonicalId === selected.canonicalId))
      )
    )
      throw new EpicSaveFailure("game-running");
  }

  protected publish(
    session: EpicSaveSession,
    patch: Partial<EpicCloudSaveState>
  ) {
    this.assertCurrent(session);
    const previous = this.states.get(session.objectId);
    const state: EpicCloudSaveState = {
      epicObjectId: session.objectId,
      status: "idle",
      pendingUpload: false,
      remoteManifest: null,
      canRunOffline: session.installed.can_run_offline === true,
      ...previous,
      supportsCloudSaves: !!session.metadata.folder,
      automaticSync: session.automaticSync,
      savePath: session.savePath,
      ...patch,
    };
    this.states.set(session.objectId, state);
    this.dependencies.emit(state);
    return state;
  }

  protected async persist(
    session: EpicSaveSession,
    patch: Partial<EpicInstallation>,
    signal?: AbortSignal
  ) {
    this.assertCurrent(session, signal);
    await updateGameRecord(levelKeys.game("epic", session.objectId), (game) => {
      this.assertCurrent(session, signal);
      if (
        !game.epicInstallation ||
        !epicOwnerMatches(game.epicInstallation.owner, session.target.owner) ||
        game.epicInstallation.artifactId !== session.target.artifactId
      )
        throw new EpicSaveFailure("operation-cancelled");
      return {
        ...game,
        epicInstallation: { ...game.epicInstallation, ...patch },
      };
    });
  }

  protected async variables(
    owned: EpicOwnedGame,
    installed: EpicInstalledGame,
    winePrefixPath?: string | null
  ) {
    if (process.platform === "linux") {
      const profile =
        winePrefixPath && Wine.isPrefixReadyForRestore(winePrefixPath)
          ? Wine.getPrefixUserProfile(winePrefixPath)
          : null;
      return {
        "{installdir}": installed.installPath,
        "{epicid}": owned.owner.epicAccountId,
        ...(profile && winePrefixPath
          ? await linuxEpicSaveVariables(winePrefixPath, profile)
          : {}),
      };
    }
    const profile = app.getPath("home");
    const variables: Record<string, string> = {
      "{installdir}": installed.installPath,
      "{epicid}": owned.owner.epicAccountId,
      "{userprofile}": profile ?? "",
      "{userdir}": app.getPath("documents"),
      "{usersavedgames}": profile ? path.join(profile, "Saved Games") : "",
    };
    if (process.platform === "win32")
      variables["{appdata}"] = process.env.LOCALAPPDATA ?? "";
    else if (process.platform === "darwin") {
      variables["{appdata}"] = path.join(
        app.getPath("home"),
        "Library",
        "Application Support"
      );
      variables["{userlibrary}"] = path.join(app.getPath("home"), "Library");
    }
    return variables;
  }

  protected async restoreRealSavePath(
    session: EpicSaveSession,
    installedFile: string
  ) {
    const input = await readManagedJson(installedFile);
    const entry = isRecord(input) ? input[session.target.artifactId] : null;
    if (!isRecord(entry)) throw new EpicSaveFailure("installation-incomplete");
    entry.save_path = session.savePath;
    await writeManagedJson(installedFile, input);
  }
}
