import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseMacBluetoothProfilerOutput } from "./mac-bluetooth-diagnostics-service.js";

describe("parseMacBluetoothProfilerOutput", () => {
  it("ignores disconnected AirPods under Not Connected and reports only connected audio devices", () => {
    const sample = `Bluetooth:

      Bluetooth Controller:
          Address: AA:BB:CC:DD:EE:FF
      Connected:
          8BitDo Ultimate MGX:
              Minor Type: Gamepad
              Services: HID
      Not Connected:
          Airpods de Rennan:
              Minor Type: Headphones
              Services: A2DP AVRCP
`;

    const result = parseMacBluetoothProfilerOutput(sample);
    assert.deepEqual(result.connectedAudioDevices, []);
    assert.equal(result.gamepadDevices.length, 1);
    assert.equal(result.gamepadDevices[0]?.name, "8BitDo Ultimate MGX");
  });

  it("captures real user audio device names with accents and apostrophes when connected", () => {
    const sample = `Bluetooth:

      Connected:
          AirPods de João:
              Minor Type: Headphones
              Services: A2DP AVRCP
          Rennan's Beats:
              Minor Type: Headset
      Not Connected:
          Old Headphones:
              Minor Type: Headphones
`;

    const result = parseMacBluetoothProfilerOutput(sample);
    assert.deepEqual(result.connectedAudioDevices, [
      "AirPods de João",
      "Rennan's Beats",
    ]);
  });
});
