import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EIGHTBITDO_VENDOR_ID,
  MacControllerInputService,
} from "./mac-controller-input-service.ts";

describe("MacControllerInputService", () => {
  it("enables direct HIDAPI 1000Hz mode when 8BitDo USB/2.4GHz is detected in auto mode", () => {
    const res = MacControllerInputService.resolveControllerEnvSync("auto", true);
    assert.equal(res.mode, "hidapi_direct");
    assert.equal(res.env.SDL_JOYSTICK_HIDAPI, "1");
    assert.equal(res.env.SDL_JOYSTICK_HIDAPI_XBOX, "1");
    assert.equal(res.env.SDL_JOYSTICK_MFI, "0");
    assert.equal(res.steamIgnoreDevices, `${EIGHTBITDO_VENDOR_ID}/0x0000`);
  });

  it("uses MFi native mode in auto mode when no 8BitDo USB/2.4GHz is detected", () => {
    const res = MacControllerInputService.resolveControllerEnvSync("auto", false);
    assert.equal(res.mode, "mfi_native");
    assert.equal(res.env.SDL_JOYSTICK_MFI, "1");
    assert.equal(res.env.SDL_JOYSTICK_HIDAPI, "0");
    assert.equal(res.steamIgnoreDevices, null);
  });

  it("respects explicit hidapi_direct override", () => {
    const res = MacControllerInputService.resolveControllerEnvSync(
      "hidapi_direct",
      false
    );
    assert.equal(res.mode, "hidapi_direct");
    assert.equal(res.env.SDL_JOYSTICK_HIDAPI, "1");
  });
});
