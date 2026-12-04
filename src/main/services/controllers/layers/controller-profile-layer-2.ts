import fs from "node:fs";
import path from "node:path";
import { ControllerProfileServiceLayer1 } from "./controller-profile-layer-1";

export class ControllerProfileServiceLayer2 extends ControllerProfileServiceLayer1 {
  public static async exportMappingForApp(
    appPath: string,
    gameOverride?: {
      enableGamepadProfile?: boolean;
      controllerProfileId?: string | null;
      playerProfileIds?: Record<string, string> | null;
    }
  ): Promise<void> {
    const state = await this.getState();
    const composite = this.buildCompositeMapping(state, gameOverride);
    const dmDir = path.join(appPath, "Contents", "Resources", "dm");
    if (fs.existsSync(dmDir)) {
      fs.writeFileSync(
        path.join(dmDir, "input_mapping.json"),
        JSON.stringify(composite, null, 2),
        "utf8"
      );
    }
  }
}
