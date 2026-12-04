import { describe, it } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore Node ESM ts-node requires .ts extension
import { isShareButtonPressed, shouldShowDownloadSection } from "./share-button.ts";
// @ts-ignore Node ESM ts-node requires .ts extension
import { useGamepadRemapCaptureStore } from "../stores/gamepad-remap-capture.store.ts";

describe("Big Picture adjustments", () => {
  it("hides empty download sections unless dragging or grabbed", () => {
    assert.equal(shouldShowDownloadSection(0, false), false);
    assert.equal(shouldShowDownloadSection(0, true), true);
    assert.equal(shouldShowDownloadSection(2, false), true);
  });

  it("detects Share button on Xbox/PS5 (17), alt Share (18), ignores D-Pad Right (15), and supports custom index", () => {
    const empty = Array.from({ length: 19 }, () => ({ pressed: false, value: 0 }));
    assert.equal(isShareButtonPressed(empty, null), false);

    const dpadRight = empty.map((b, i) => (i === 15 ? { pressed: true, value: 1 } : b));
    assert.equal(isShareButtonPressed(dpadRight, null), false);

    const xboxShare = empty.map((b, i) => (i === 17 ? { pressed: true, value: 1 } : b));
    assert.equal(isShareButtonPressed(xboxShare, null), true);

    const altShare = empty.map((b, i) => (i === 18 ? { pressed: true, value: 1 } : b));
    assert.equal(isShareButtonPressed(altShare, null), true);

    const customBtn = empty.map((b, i) => (i === 10 ? { pressed: true, value: 1 } : b));
    assert.equal(isShareButtonPressed(customBtn, null), false);
    assert.equal(isShareButtonPressed(customBtn, 10), true);
  });

  it("keeps remap capture active during release cooldown to prevent Select opening Friends", async () => {
    const store = useGamepadRemapCaptureStore.getState();
    store.setCapturing(true);
    assert.equal(useGamepadRemapCaptureStore.getState().isCapturing, true);

    store.setCapturing(false, 80);
    assert.equal(useGamepadRemapCaptureStore.getState().isCapturing, true);

    await new Promise((resolve) => setTimeout(resolve, 110));
    assert.equal(useGamepadRemapCaptureStore.getState().isCapturing, false);
  });
});
