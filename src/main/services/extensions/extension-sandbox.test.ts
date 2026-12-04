import { describe, it } from "node:test";
import assert from "node:assert";
import { executeExtensionScript } from "./extension-sandbox.js";
import type { ExtensionBundlePayload } from "./extension-types.js";

describe("ExtensionSandbox in-memory VM Execution", () => {
  it("should execute an extension script and expose getFeed", async () => {
    const payload: ExtensionBundlePayload = {
      manifest: {
        id: "mock-feed",
        name: "Mock Feed",
        version: "1.0.0",
        type: "feed",
      },
      code: `
        exports.getFeed = async (ctx, category) => {
          return [
            {
              title: "Mock Title 1",
              cleanTitle: "Mock Title 1",
              link: "https://mock.site/item-1"
            }
          ];
        };
      `,
    };

    const { exports, context } = executeExtensionScript(payload);
    assert.strictEqual(typeof exports.getFeed, "function");

    const feed = await exports.getFeed!(context, "latest");
    assert.strictEqual(feed.length, 1);
    assert.strictEqual(feed[0].cleanTitle, "Mock Title 1");
  });

  it("should execute an action extension and return computed result", async () => {
    const payload: ExtensionBundlePayload = {
      manifest: {
        id: "mock-action",
        name: "Mock Action",
        version: "1.0.0",
        type: "action",
      },
      code: `
        exports.runAction = async (ctx, params) => {
          return {
            success: true,
            platform: ctx.env.PLATFORM,
            message: "Ran action with " + (params?.target || "default")
          };
        };
      `,
    };

    const { exports, context } = executeExtensionScript(payload, {
      target: "wine-env",
    });
    assert.strictEqual(typeof exports.runAction, "function");

    const result = await exports.runAction!(context, { target: "wine-env" });
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.message, "Ran action with wine-env");
    assert.strictEqual(result.platform, process.platform);
  });
});
