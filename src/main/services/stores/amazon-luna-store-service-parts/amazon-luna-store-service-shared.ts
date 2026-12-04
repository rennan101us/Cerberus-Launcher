
export const LUNA_PARTITION = "persist:amazon_luna";

export const MODERN_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

export function isRealAmazonAuthCookie(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith("at-") ||
    lower.startsWith("sess-at-") ||
    lower === "x-main" ||
    lower.startsWith("x-acb")
  );
}

export const POPULAR_LUNA_TITLES = [
  {
    id: "B089XT5S4W",
    title: "Fortnite",
    cover: "https://cdn2.unrealengine.com/blade-2560x1440-2560x1440-d4e557252a0a.jpg",
    hero: "https://cdn2.unrealengine.com/14br-consoles-1920x1080-wlogo-1920x1080-432974386.jpg",
    logo: "https://cdn2.unrealengine.com/fortnite-white-logo-1000x350-1000x350-388277636.png",
  },
  {
    id: "B0B8S8M61P",
    title: "Fallout 3: Game of the Year Edition",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22370/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22370/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22370/logo.png",
  },
  {
    id: "B0B8S6K31N",
    title: "Fallout: New Vegas Ultimate Edition",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/logo.png",
  },
  {
    id: "B0C1J9P8X2",
    title: "Control Ultimate Edition",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/870780/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/870780/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/870780/logo.png",
  },
  {
    id: "B09V7N4L3P",
    title: "Resident Evil 2",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/logo.png",
  },
  {
    id: "B09W4M7K1L",
    title: "Metro Exodus",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/412020/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/412020/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/412020/logo.png",
  },
  {
    id: "B0B6K4M82P",
    title: "Trackmania",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2225070/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2225070/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2225070/logo.png",
  },
  {
    id: "B0D1K9N4P2",
    title: "LEGO Star Wars: The Complete Saga",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/32440/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/32440/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/32440/logo.png",
  },
  {
    id: "B09X4K8M1P",
    title: "Alien: Isolation",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/214490/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/214490/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/214490/logo.png",
  },
  {
    id: "B0C8K4M7N2",
    title: "Overcooked! 2",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/728880/library_600x900.jpg",
    hero: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/728880/library_hero.jpg",
    logo: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/728880/logo.png",
  },
];
