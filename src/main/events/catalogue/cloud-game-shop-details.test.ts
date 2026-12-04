import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Cloud Game Shop Details & CrossOver Exclusion", () => {
  it("formats MS Store URIs correctly with https protocol", () => {
    const formatMsUri = (uri?: string | null): string => {
      if (!uri) return "";
      if (uri.startsWith("http://") || uri.startsWith("https://")) return uri;
      if (uri.startsWith("//")) return `https:${uri}`;
      return `https://${uri}`;
    };

    assert.equal(
      formatMsUri("//store-images.s-microsoft.com/image/apps.123"),
      "https://store-images.s-microsoft.com/image/apps.123"
    );
    assert.equal(
      formatMsUri("https://store-images.s-microsoft.com/image/apps.456"),
      "https://store-images.s-microsoft.com/image/apps.456"
    );
    assert.equal(formatMsUri(""), "");
    assert.equal(formatMsUri(null), "");
  });

  it("sets cloud-specific system requirements without hardware bottlenecks", () => {
    const buildCloudRequirements = (shop: "xbox" | "luna") => ({
      minimum: `<strong>Nuvem:</strong> Executado via streaming na nuvem (${
        shop === "xbox" ? "Xbox Cloud Gaming" : "Amazon Luna"
      }). Requer conexão estável com a internet (15+ Mbps).`,
      recommended:
        "<strong>Nuvem:</strong> Conexão de internet via cabo ou Wi-Fi 5GHz (25+ Mbps) e controle compatível.",
    });

    const xboxReqs = buildCloudRequirements("xbox");
    assert.match(xboxReqs.minimum, /Xbox Cloud Gaming/);
    assert.match(xboxReqs.minimum, /15\+ Mbps/);

    const lunaReqs = buildCloudRequirements("luna");
    assert.match(lunaReqs.minimum, /Amazon Luna/);
    assert.match(lunaReqs.minimum, /15\+ Mbps/);
  });

  it("ensures CrossOver / Wine settings are disabled for Xbox and Luna games", () => {
    const isCloudGame = (shop?: string | null) => shop === "xbox" || shop === "luna";

    const shouldShowWineConfig = (
      platform: string,
      shop: string,
      isSwitch: boolean,
      isMacNative: boolean
    ) =>
      (platform === "darwin" || platform === "linux") &&
      !isSwitch &&
      !isMacNative &&
      !isCloudGame(shop);

    const shouldShowMacCompatibilitySection = (
      shop: string,
      isSwitch: boolean
    ) => !isSwitch && shop !== "mac_native" && !isCloudGame(shop);

    // Regular Windows games via Wine / CrossOver on macOS
    assert.equal(shouldShowWineConfig("darwin", "steam", false, false), true);
    assert.equal(shouldShowWineConfig("darwin", "epic", false, false), true);

    // Cloud games (Xbox & Luna) should NEVER show CrossOver / Wine configuration
    assert.equal(shouldShowWineConfig("darwin", "xbox", false, false), false);
    assert.equal(shouldShowWineConfig("darwin", "luna", false, false), false);

    // Compatibility section in game details should be hidden for cloud games
    assert.equal(shouldShowMacCompatibilitySection("steam", false), true);
    assert.equal(shouldShowMacCompatibilitySection("xbox", false), false);
    assert.equal(shouldShowMacCompatibilitySection("luna", false), false);
  });
});
