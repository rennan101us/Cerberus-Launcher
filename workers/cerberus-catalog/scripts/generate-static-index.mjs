import fs from "node:fs/promises";
import path from "node:path";

const OUT_PATH =
  process.argv[2] || path.resolve(process.cwd(), "dist/catalog-names.json");

async function main() {
  const res = await fetch(
    "https://store.steampowered.com/api/featuredcategories/?l=english&cc=US",
    { headers: { "User-Agent": "CerberusStaticIndex/1.0" } }
  );
  if (!res.ok) {
    throw new Error(`Steam featuredcategories failed (${res.status})`);
  }

  const data = await res.json();
  const buckets = [
    ...(data.top_sellers?.items ?? []),
    ...(data.new_releases?.items ?? []),
    ...(data.coming_soon?.items ?? []),
    ...(data.specials?.items ?? []),
  ];

  const seen = new Set();
  const items = [];
  for (const item of buckets) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push({
      objectId: String(item.id),
      shop: "steam",
      title: String(item.name ?? ""),
      coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_600x900.jpg`,
    });
  }

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(
    OUT_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        count: items.length,
        items,
      },
      null,
      2
    ),
    "utf8"
  );
  console.log(`Generated ${items.length} static catalog entries at ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
