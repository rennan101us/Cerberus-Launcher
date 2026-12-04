import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ControllerProfile, ControllersState } from "@types";
import { controllerProfilesSublevel } from "@main/level";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "@main/services/nxnative/nx-paths";
import {
  createFactoryProfiles,
  profileToExportDict,
} from "./controller-profile-shared";

export class ControllerProfileServiceLayer1 {
  protected static readonly STATE_KEY = "state";

  public static async getState(): Promise<ControllersState> {
    try {
      const saved = await controllerProfilesSublevel.get(this.STATE_KEY);
      if (saved && Array.isArray(saved.profiles) && saved.profiles.length > 0) {
        return saved;
      }
    } catch {
      // first launch
    }

    const factory = createFactoryProfiles();
    const initial: ControllersState = {
      profiles: factory,
      activeProfileId: factory[0].id,
      playerProfileIds: {
        "0": factory[0].id,
      },
    };
    await controllerProfilesSublevel.put(this.STATE_KEY, initial);
    return initial;
  }

  public static resolveProfileForSlot(
    state: ControllersState,
    slot: number,
    gameOverride?: {
      controllerProfileId?: string | null;
      playerProfileIds?: Record<string, string> | null;
    }
  ): ControllerProfile {
    const key = String(slot);
    const overrideId =
      gameOverride?.playerProfileIds?.[key] ||
      (slot === 0 ? gameOverride?.controllerProfileId : null);

    const resolvedId =
      overrideId || state.playerProfileIds[key] || state.activeProfileId;
    return (
      state.profiles.find((p) => p.id === resolvedId) ||
      state.profiles.find((p) => p.id === state.activeProfileId) ||
      state.profiles[0]
    );
  }

  public static buildCompositeMapping(
    state: ControllersState,
    gameOverride?: {
      enableGamepadProfile?: boolean;
      controllerProfileId?: string | null;
      playerProfileIds?: Record<string, string> | null;
    }
  ): Record<string, unknown> {
    const enabled = gameOverride?.enableGamepadProfile ?? true;
    const p0 = this.resolveProfileForSlot(state, 0, gameOverride);
    const root = profileToExportDict(p0, enabled);

    const players: Record<string, unknown> = {};
    for (let i = 0; i < 8; i++) {
      const p = this.resolveProfileForSlot(state, i, gameOverride);
      players[String(i)] = profileToExportDict(p, enabled);
    }
    root.players = players;
    return root;
  }

  public static async exportGlobalMappingToDisk(
    providedState?: ControllersState
  ): Promise<void> {
    const state = providedState ?? (await this.getState());
    const composite = this.buildCompositeMapping(state);
    const jsonText = JSON.stringify(composite, null, 2);

    try {
      const appSupport = await NxPathsService.getAppSupportDirectory();
      fs.mkdirSync(appSupport, { recursive: true });
      fs.writeFileSync(
        path.join(appSupport, "input_mapping.json"),
        jsonText,
        "utf8"
      );

      const defaultAppSupport = NxPathsService.getDefaultAppSupportDirectory();
      if (path.resolve(defaultAppSupport) !== path.resolve(appSupport)) {
        fs.mkdirSync(defaultAppSupport, { recursive: true });
        fs.writeFileSync(
          path.join(defaultAppSupport, "input_mapping.json"),
          jsonText,
          "utf8"
        );
      }

      // Propagate to ported .app bundles in output directory
      const outputDir = await NxPathsService.getOutputDirectory();
      if (fs.existsSync(outputDir)) {
        for (const entry of fs.readdirSync(outputDir)) {
          if (!entry.endsWith(".app")) continue;
          const dmDir = path.join(
            outputDir,
            entry,
            "Contents",
            "Resources",
            "dm"
          );
          if (fs.existsSync(dmDir)) {
            fs.writeFileSync(
              path.join(dmDir, "input_mapping.json"),
              jsonText,
              "utf8"
            );
          }
        }
      }
    } catch (err) {
      AppLogHub.warn(
        "controllers",
        `Aviso ao exportar input_mapping.json: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  public static async saveState(
    state: ControllersState
  ): Promise<ControllersState> {
    await controllerProfilesSublevel.put(this.STATE_KEY, state);
    await this.exportGlobalMappingToDisk(state);
    return state;
  }

  public static async saveProfile(
    profile: ControllerProfile,
    syncKeyboardGlobally = false
  ): Promise<ControllersState> {
    const state = await this.getState();
    const idx = state.profiles.findIndex((p) => p.id === profile.id);
    if (idx >= 0) {
      state.profiles[idx] = profile;
    } else {
      state.profiles.push(profile);
    }

    if (syncKeyboardGlobally) {
      for (let i = 0; i < state.profiles.length; i++) {
        state.profiles[i] = {
          ...state.profiles[i],
          keyboardBindings: profile.keyboardBindings,
          keyboardMovement: profile.keyboardMovement,
          mouseBindings: profile.mouseBindings,
          mouseMode: profile.mouseMode,
          mouseAsRightStick: profile.mouseAsRightStick,
          mouseSensitivity: profile.mouseSensitivity,
          mouseInvertX: profile.mouseInvertX,
          mouseInvertY: profile.mouseInvertY,
          mouseRightStickMode: profile.mouseRightStickMode,
          mouseSwitch2Enabled: profile.mouseSwitch2Enabled,
          mouseSwitch2PointerSpeed: profile.mouseSwitch2PointerSpeed,
          mouseSwitch2LockCursor: profile.mouseSwitch2LockCursor,
          mouseSwitch2PrimaryButton: profile.mouseSwitch2PrimaryButton,
          mouseSwitch2Side: profile.mouseSwitch2Side,
          mouseSwitch2InvertY: profile.mouseSwitch2InvertY,
        };
      }
    }

    return this.saveState(state);
  }

  public static async createProfile(
    name: string,
    templateId?: string
  ): Promise<{ state: ControllersState; created: ControllerProfile }> {
    const state = await this.getState();
    const base =
      state.profiles.find((p) => p.id === templateId) ||
      state.profiles.find((p) => p.id === state.activeProfileId) ||
      createFactoryProfiles()[0];

    const created: ControllerProfile = {
      ...structuredClone(base),
      id: crypto.randomUUID(),
      name: name.trim() || `Perfil ${state.profiles.length + 1}`,
      isDefault: false,
    };
    state.profiles.push(created);
    state.activeProfileId = created.id;
    await this.saveState(state);
    return { state, created };
  }

  public static async duplicateProfile(
    profileId: string
  ): Promise<{ state: ControllersState; created: ControllerProfile }> {
    const state = await this.getState();
    const source =
      state.profiles.find((p) => p.id === profileId) || state.profiles[0];
    return this.createProfile(`${source.name} (Cópia)`, source.id);
  }

  public static async deleteProfile(
    profileId: string
  ): Promise<ControllersState> {
    const state = await this.getState();
    const target = state.profiles.find((p) => p.id === profileId);
    if (!target || target.isDefault || state.profiles.length <= 1) {
      return state;
    }

    state.profiles = state.profiles.filter((p) => p.id !== profileId);
    const fallbackId = state.profiles[0].id;
    if (state.activeProfileId === profileId) {
      state.activeProfileId = fallbackId;
    }
    for (const slot of Object.keys(state.playerProfileIds)) {
      if (state.playerProfileIds[slot] === profileId) {
        state.playerProfileIds[slot] = fallbackId;
      }
    }
    return this.saveState(state);
  }

  public static async setPlayerProfile(
    playerSlot: number,
    profileId: string
  ): Promise<ControllersState> {
    const state = await this.getState();
    const key = String(Math.max(0, Math.min(7, playerSlot)));
    state.playerProfileIds[key] = profileId;
    if (playerSlot === 0) {
      state.activeProfileId = profileId;
    }
    return this.saveState(state);
  }
}
