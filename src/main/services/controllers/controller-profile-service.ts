import { MacBluetoothDiagnosticsService } from "./mac-bluetooth-diagnostics-service";
import { ControllerProfileServiceLayer3 } from "./layers/controller-profile-layer-3";
export * from "./layers/controller-profile-shared";

export class ControllerProfileService extends ControllerProfileServiceLayer3 {
  public static async restartGameControllerDaemon(): Promise<{
    success: boolean;
    message: string;
  }> {
    return MacBluetoothDiagnosticsService.restartGameControllerDaemon();
  }

  public static async getBluetoothDiagnostics() {
    return MacBluetoothDiagnosticsService.getDiagnostics();
  }
}
