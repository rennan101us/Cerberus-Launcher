import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";

function createSoundwaveSandbox() {
  const layer2Path = path.resolve(
    process.cwd(),
    "src/main/services/agent/voice/soundwave-window-service-parts/soundwave-window-service-layer-2.ts"
  );
  const source = fs.readFileSync(layer2Path, "utf8");
  const scriptMatch = source.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Expected inline script in Soundwave Layer 2 HTML");

  const noop = () => undefined;

  const makeEl = (id: string) => ({
    id,
    src: "",
    textContent: "",
    clientHeight: 24,
    style: {
      display: "",
      transform: "",
      flexDirection: "",
      height: "",
      opacity: "",
      setProperty: noop,
    },
    classList: { add: noop, remove: noop },
    addEventListener: noop,
    contains() {
      return false;
    },
    focus: noop,
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 100, height: 100 };
    },
  });

  const elements: Record<string, ReturnType<typeof makeEl>> = {
    swGame: makeEl("swGame"),
    pill: makeEl("pill"),
    waveStage: makeEl("waveStage"),
    avatar: makeEl("avatar"),
    avatarBtn: makeEl("avatarBtn"),
    notifBadge: makeEl("notifBadge"),
    fxLayer: makeEl("fxLayer"),
  };

  let fakeNow = 10_000;
  const scheduledTimeouts: Array<{ fn: () => void; at: number }> = [];

  const sandboxWindow: Record<string, unknown> = {
    addEventListener: noop,
    screen: { availLeft: 0, availWidth: 1920, width: 1920 },
    screenX: 1600,
    outerWidth: 148,
    innerWidth: 148,
  };

  const sandbox = {
    window: sandboxWindow,
    document: {
      title: "",
      documentElement: { style: { setProperty: noop } },
      getElementById: (id: string) => elements[id] ?? null,
      querySelectorAll: () => [],
      createElement: () => makeEl("dynamic"),
    },
    Date: { now: () => fakeNow },
    Math,
    Number,
    String,
    Boolean,
    Array,
    setTimeout: (fn: () => void, ms: number) => {
      scheduledTimeouts.push({ fn, at: fakeNow + ms });
      return scheduledTimeouts.length;
    },
    setInterval: () => 0,
    requestAnimationFrame: () => 0,
    Audio: class {
      volume = 1;
      play() {
        return Promise.resolve();
      }
    },
  };

  vm.runInNewContext(scriptMatch[1], sandbox);

  return {
    win: sandboxWindow as {
      __updateSoundwave: (payload: Record<string, unknown>) => void;
      __onSoundwaveToast: (durationMs?: number) => void;
      __setUnreadCount: (count: number) => void;
    },
    avatarEl: elements.avatar,
    advanceTime(ms: number) {
      fakeNow += ms;
      for (let i = scheduledTimeouts.length - 1; i >= 0; i--) {
        if (scheduledTimeouts[i].at <= fakeNow) {
          const item = scheduledTimeouts.splice(i, 1)[0];
          item.fn();
        }
      }
    },
  };
}

describe("Soundwave attention animation on toasts & notifications", () => {
  it("bundles attention, happy, pout, and headpat SVGs in resources/", () => {
    const resourcesDir = path.resolve(process.cwd(), "resources");
    for (const file of [
      "cerberus-attention-idle.svg",
      "cerberus-happy-idle.svg",
      "cerberus-pout-idle.svg",
      "cerberus-head-pat.svg",
    ]) {
      const fullPath = path.join(resourcesDir, file);
      assert.ok(fs.existsSync(fullPath), `Expected ${file} in resources/`);
      assert.ok(
        fs.statSync(fullPath).size > 1000,
        `Expected ${file} to be non-empty`
      );
    }
  });

  it("keeps the attention animation active during a toast even when __updateSoundwave runs with idle mode", () => {
    const { win, avatarEl, advanceTime } = createSoundwaveSandbox();
    const avatars = {
      idle: "data:image/svg+xml;base64,IDLE",
      attention: "data:image/svg+xml;base64,ATTENTION",
      speaking: "data:image/svg+xml;base64,SPEAKING",
      happy: "data:image/svg+xml;base64,HAPPY",
      pout: "data:image/svg+xml;base64,POUT",
      headpat: "data:image/svg+xml;base64,HEADPAT",
    };

    win.__updateSoundwave({
      mode: "idle",
      accentColor: "#16b195",
      level: 0,
      avatars,
      avatarUri: avatars.idle,
    });
    assert.equal(avatarEl.src, avatars.idle);

    win.__onSoundwaveToast(4000);
    assert.equal(avatarEl.src, avatars.attention);

    // Subsequent state updates must not clobber the active attention expression
    win.__updateSoundwave({
      mode: "idle",
      accentColor: "#16b195",
      level: 0,
      avatarUri: avatars.idle,
    });
    assert.equal(avatarEl.src, avatars.attention);

    // Once the toast attention duration elapses, avatar returns to idle
    advanceTime(4200);
    assert.equal(avatarEl.src, avatars.idle);
  });
});
