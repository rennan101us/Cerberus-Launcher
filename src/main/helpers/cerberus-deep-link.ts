import type { GameShop } from "@types";

export const CERBERUS_PROTOCOL = "cerberus";
const LEGACY_PROTOCOL = "hydralauncher";

const gameShops = new Set<string>([
  "steam",
  "epic",
  "gog",
  "custom",
  "launchbox",
  "switch1",
  "switch2",
  "mac_native",
  "xbox",
  "luna",
] satisfies GameShop[]);

export const parseCerberusDeepLink = (value?: string): URL | null => {
  if (!value) return null;
  try {
    const link = new URL(value);
    if (!link.host || link.username || link.password || link.port) return null;

    if (
      link.protocol !== `${CERBERUS_PROTOCOL}:` &&
      !(link.protocol === `${LEGACY_PROTOCOL}:` && link.host === "run")
    ) {
      return null;
    }

    if (
      link.host === "run" &&
      (!gameShops.has(link.searchParams.get("shop") ?? "") ||
        !link.searchParams.get("objectId")?.trim())
    ) {
      return null;
    }

    return link;
  } catch {
    return null;
  }
};

export const buildRunDeepLink = (
  shop: GameShop,
  objectId: string,
  protocol = CERBERUS_PROTOCOL
) => {
  const query = new URLSearchParams({ shop, objectId });
  return `${protocol}://run?${query}`;
};

/** Existing Steam shortcuts use the old URL as their stable artwork and app ID seed. */
export const buildLegacyRunDeepLink = (shop: GameShop, objectId: string) =>
  buildRunDeepLink(shop, objectId, LEGACY_PROTOCOL);
