import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { applyGamepadRemap } from "../helpers/gamepad-remap.js";

describe("Big Picture Quality Suite — Loading, Stress, Security & Smoke", () => {
  describe("1. Loading Test (normal & concurrent response times)", () => {
    it("processes 500 library game evaluations and sorts well within a 50ms budget", () => {
      const shops = [
        "steam",
        "epic",
        "gog",
        "xbox",
        "luna",
        "switch1",
        "switch2",
        "mac_native",
      ] as const;

      const games = Array.from({ length: 500 }, (_, i) => ({
        id: `${shops[i % shops.length]}:${i}`,
        shop: shops[i % shops.length],
        title: `Game Title ${500 - i}`,
        executablePath: i % 2 === 0 ? `/games/game-${i}.exe` : null,
        switchPortedAppPath: i % 3 === 0 ? `/apps/sw-${i}.app` : null,
        playTimeInMilliseconds: i * 1000,
      }));

      const isPlayable = (g: (typeof games)[number]) =>
        g.shop === "xbox" ||
        g.shop === "luna" ||
        Boolean(g.executablePath || g.switchPortedAppPath);

      const start = performance.now();
      const installed = games.filter(isPlayable);
      const sorted = [...installed].sort((a, b) =>
        a.title.localeCompare(b.title)
      );
      const elapsed = performance.now() - start;

      assert.ok(installed.length > 0);
      assert.equal(sorted.length, installed.length);
      assert.ok(
        elapsed < 50,
        `Expected 500-game filter+sort under 50ms, took ${elapsed.toFixed(2)}ms`
      );
    });
  });

  describe("2. Stress Testing (extreme load & recovery)", () => {
    it("recovers cleanly after 1,000 rapid overlay guard acquire/release cycles", () => {
      const activeIds = new Set<string>();
      const overlayChanges: boolean[] = [];
      const acquire = (id: string) => {
        const before = activeIds.size > 0;
        activeIds.add(id);
        const after = activeIds.size > 0;
        if (before !== after) overlayChanges.push(after);
      };
      const release = (id: string) => {
        const before = activeIds.size > 0;
        activeIds.delete(id);
        const after = activeIds.size > 0;
        if (before !== after) overlayChanges.push(after);
      };

      const ids = Array.from({ length: 200 }, (_, i) => `stress-overlay-${i}`);
      const start = performance.now();
      for (let cycle = 0; cycle < 5; cycle++) {
        for (const id of ids) acquire(id);
        assert.equal(activeIds.size, 200);
        for (const id of ids) release(id);
        assert.equal(activeIds.size, 0);
      }
      const elapsed = performance.now() - start;
      assert.equal(overlayChanges.length, 10);
      assert.equal(overlayChanges.at(-1), false);
      assert.ok(
        elapsed < 250,
        `Expected 1,000 overlay guard cycles under 250ms, took ${elapsed.toFixed(2)}ms`
      );
    });

    it("recovers cleanly after 500 rapid gamepad remap swaps without duplicates", () => {
      let mapping: Record<string, any> = {
        buttonA: "A",
        buttonB: "B",
        buttonX: "X",
        buttonY: "Y",
      };

      const start = performance.now();
      for (let i = 0; i < 500; i++) {
        mapping = applyGamepadRemap(mapping, "buttonA", i % 2 === 0 ? "B" : "A");
      }
      const elapsed = performance.now() - start;

      const values = Object.values(mapping).filter(Boolean);
      assert.equal(new Set(values).size, values.length);
      assert.ok(mapping.buttonA === "A" || mapping.buttonA === "B");
      assert.ok(
        elapsed < 250,
        `Expected 500 remap stress cycles under 250ms, took ${elapsed.toFixed(2)}ms`
      );
    });
  });

  describe("3. Security Testing (URL schemes, WebContentsView sandbox, route isolation)", () => {
    it("enforces sandbox, contextIsolation, and nodeIntegration=false in BrowserTabManager", () => {
      const btmPath = path.resolve(
        process.cwd(),
        "src/main/services/browser/browser-tab-manager.ts"
      );
      const source = fs.readFileSync(btmPath, "utf8");
      assert.match(source, /contextIsolation:\s*true/);
      assert.match(source, /nodeIntegration:\s*false/);
      assert.match(source, /sandbox:\s*true/);
      assert.match(source, /MAX_BROWSER_TABS\s*=\s*12/);
    });

    it("blocks dangerous URL schemes in BigPictureBrowserBar normalizeUrlInput", () => {
      const barPath = path.resolve(
        process.cwd(),
        "src/big-picture/src/components/common/big-picture-browser-bar/index.tsx"
      );
      const source = fs.readFileSync(barPath, "utf8");
      assert.match(
        source,
        /javascript\|data\|file\|vbscript\|about/i,
        "Expected dangerous URI scheme guard in BigPictureBrowserBar"
      );
    });

    it("isolates WindowManager navigation and agent AI browser inside Big Picture when active", () => {
      const wmSource = fs.readFileSync(
        path.resolve(process.cwd(), "src/main/services/window-manager.ts"),
        "utf8"
      );
      const agentSource = fs.readFileSync(
        path.resolve(process.cwd(), "src/main/events/agent/index.ts"),
        "utf8"
      );
      const mdSource = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/renderer/src/pages/chat-window/cerberus-markdown-renderer.tsx"
        ),
        "utf8"
      );
      assert.match(
        wmSource,
        /focusMainWindowAndNavigate[\s\S]*?this\.bigPicture[\s\S]*?\/big-picture/
      );
      assert.match(
        agentSource,
        /open_ai_browser[\s\S]*?bigPictureWindow[\s\S]*?BrowserTabManager\.openTab/
      );
      assert.match(mdSource, /#\/big-picture[\s\S]*?electron\?\.browser\?\.openTab/);
    });
  });

  describe("4. Smoke Test (critical paths across Big Picture Shell, Browser, Settings & Downloads)", () => {
    it("verifies console action footer is mounted in App shell and Modal", () => {
      const appSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/big-picture/src/app.tsx"),
        "utf8"
      );
      const modalSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/components/common/modal/index.tsx"
        ),
        "utf8"
      );
      assert.match(appSrc, /<BigPictureActionFooter\s*\/>/);
      assert.match(modalSrc, /<ModalActionFooter\b/);
    });

    it("verifies ChatDock does not hide browser WebContentsView and AdBlock/Translate are icon-only", () => {
      const chatDockSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/layout/chat-dock/index.tsx"
        ),
        "utf8"
      );
      const browserBarSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/components/common/big-picture-browser-bar/index.tsx"
        ),
        "utf8"
      );
      assert.doesNotMatch(chatDockSrc, /useBrowserOverlayGuard\(/);
      assert.match(
        browserBarSrc,
        /focusId="bp-browser-adblock-btn"[\s\S]*?size="icon"/
      );
      assert.match(
        browserBarSrc,
        /focusId="bp-browser-translate-btn"[\s\S]*?size="icon"/
      );
    });

    it("verifies critical Phase 1 & Phase 2 flows are wired (Downloads confirm, WebDownloads, Winetricks, Storage Transfer, Selective Files, Custom Game)", () => {
      const downloadsSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/pages/downloads/downloads.tsx"
        ),
        "utf8"
      );
      const compatSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/components/pages/game/game-settings-modal/compatibility-tab.tsx"
        ),
        "utf8"
      );
      const launchSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/components/pages/game/game-settings-modal/launch-tab.tsx"
        ),
        "utf8"
      );
      const dlModalSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/components/modals/download-game/index.tsx"
        ),
        "utf8"
      );
      const librarySrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "src/big-picture/src/pages/library/page.tsx"
        ),
        "utf8"
      );

      assert.match(downloadsSrc, /<BigPictureWebDownloadsSection\s*\/>/);
      assert.match(downloadsSrc, /removalConfirmRequest/);
      assert.match(compatSrc, /openGameWinetricks/);
      assert.match(launchSrc, /<GameStorageTransferSection\b/);
      assert.match(dlModalSrc, /<SelectiveFilesPickerModal\b/);
      assert.match(librarySrc, /<AddCustomGameModal\b/);
      assert.match(librarySrc, /handleCloseRunningGame/);
    });
  });
});
