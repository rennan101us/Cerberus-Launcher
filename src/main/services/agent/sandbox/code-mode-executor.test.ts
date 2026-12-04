import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LocalCodeModeExecutor,
  DestructiveActionGuardError,
} from "./code-mode-executor.js";
import { normalizeHighlightThemeId } from "../tools/cerberus-settings-actions.js";

describe("LocalCodeModeExecutor (Cloudflare Code Mode Local) & Settings Normalization", () => {
  it("executes multi-step async plans in 1 turn and returns structured result + logs", async () => {
    const calls: string[] = [];
    const mockApi = {
      catalogue: {
        search: async (q: string) => {
          calls.push(`search:${q}`);
          return { summary: `Found ${q}`, cards: [] };
        },
      },
      library: {
        toggleFavorite: async (title: string) => {
          calls.push(`fav:${title}`);
          return { ok: true, message: "Favoritado" };
        },
      },
      settings: {
        setHighlightTheme: async (theme: string) => {
          calls.push(`theme:${theme}`);
          return { ok: true, message: "Tema aplicado" };
        },
      },
    };

    const code = `
      const s = await cerberus.catalogue.search("Hades");
      const f = await cerberus.library.toggleFavorite("Hades");
      const t = await cerberus.settings.setHighlightTheme("roxo");
      console.log("done");
      return { s: s.summary, fav: f.ok, theme: t.ok };
    `;

    const res = await LocalCodeModeExecutor.execute(code, mockApi);
    assert.equal(res.ok, true);
    assert.deepEqual(calls, ["search:Hades", "fav:Hades", "theme:roxo"]);
    assert.deepEqual(res.result, { s: "Found Hades", fav: true, theme: true });
    assert.deepEqual(res.logs, ["done"]);
  });

  it("blocks forbidden host escapes (require, process, eval)", async () => {
    const res1 = await LocalCodeModeExecutor.execute('return require("fs");', {});
    assert.equal(res1.ok, false);
    assert.match(res1.error || "", /segurança/i);

    const res2 = await LocalCodeModeExecutor.execute("return process.env;", {});
    assert.equal(res2.ok, false);
  });

  it("intercepts destructive actions with requiresConfirmation instead of executing blindly", async () => {
    const mockApi = {
      library: {
        uninstall: async (title: string, confirmed?: boolean) => {
          if (!confirmed) {
            throw new DestructiveActionGuardError(
              `uninstall("${title}")`,
              "Confirmação necessária"
            );
          }
          return { ok: true };
        },
      },
    };

    const blocked = await LocalCodeModeExecutor.execute(
      'return await cerberus.library.uninstall("Hades");',
      mockApi
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.requiresConfirmation?.action, 'uninstall("Hades")');

    const allowed = await LocalCodeModeExecutor.execute(
      'return await cerberus.library.uninstall("Hades", true);',
      mockApi
    );
    assert.equal(allowed.ok, true);
  });

  it("normalizes Portuguese and English color theme aliases", () => {
    assert.equal(normalizeHighlightThemeId("roxo elétrico"), "electricPurple");
    assert.equal(normalizeHighlightThemeId("vermelho"), "nintendoRed");
    assert.equal(normalizeHighlightThemeId("emeraldGreen"), "emeraldGreen");
    assert.equal(normalizeHighlightThemeId("inexistente"), null);
  });
});
