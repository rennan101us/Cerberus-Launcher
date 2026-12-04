import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeForceNowLaunchUrl,
  extractSteamAppIdFromUrl,
  isRealNvidiaAuthCookie,
} from "./geforce-now-helpers.ts";

test("extractSteamAppIdFromUrl extracts app id from Steam store URLs", () => {
  assert.equal(
    extractSteamAppIdFromUrl(
      "https://store.steampowered.com/app/1091500/Cyberpunk_2077/"
    ),
    "1091500"
  );
  assert.equal(extractSteamAppIdFromUrl("https://example.com/other"), null);
  assert.equal(extractSteamAppIdFromUrl(undefined), null);
});

test("buildGeForceNowLaunchUrl builds play.geforcenow.com deep link", () => {
  assert.equal(
    buildGeForceNowLaunchUrl("100112211"),
    "https://play.geforcenow.com/games?game-id=100112211&lang=en_US"
  );
  assert.equal(buildGeForceNowLaunchUrl(""), "https://play.geforcenow.com/");
});

test("isRealNvidiaAuthCookie accepts NVIDIA/GFN auth cookies and rejects unrelated domains", () => {
  assert.equal(isRealNvidiaAuthCookie("starfleet_session", ".nvidia.com"), true);
  assert.equal(isRealNvidiaAuthCookie("gfn_token", "play.geforcenow.com"), true);
  assert.equal(isRealNvidiaAuthCookie("oidc_auth", ".nvidiagrid.net"), true);
  assert.equal(isRealNvidiaAuthCookie("auth_token", ".example.com"), false);
  assert.equal(isRealNvidiaAuthCookie("_ga", ".nvidia.com"), false);
});
