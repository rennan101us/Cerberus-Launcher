import {
  buildPcPortSourcePayload,
  buildMasterManifestPayload,
} from "./sources";

export interface Env {
  STEAMGRIDDB_API_KEY?: string;
  CATALOG_CACHE_TTL_SEARCH?: string;
  CATALOG_CACHE_TTL_DETAILS?: string;
  CATALOG_CACHE_TTL_ASSETS?: string;
  CATALOG_NAMES_URL?: string;
  CATALOG_SOURCES_JSON?: string;
  CATALOG_PC_PORT_SOURCE_JSON?: string;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(
  body: unknown,
  status = 200,
  maxAgeSeconds = 0
): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    ...CORS_HEADERS,
  };
  if (status === 200 && maxAgeSeconds > 0) {
    headers["Cache-Control"] =
      `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 7}`;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function withEdgeCache(
  request: Request,
  ctx: ExecutionContext,
  ttlSeconds: number,
  producer: () => Promise<Response>
): Promise<Response> {
  const cache = caches.default;
  const cached = await cache.match(request);
  if (cached) return cached;

  const fresh = await producer();
  if (fresh.status === 200 && ttlSeconds > 0) {
    ctx.waitUntil(cache.put(request, fresh.clone()));
  }
  return fresh;
}

async function handleSteamSearch(
  query: string,
  ttl: number
): Promise<Response> {
  const normalized = query.trim();
  if (!normalized) {
    return jsonResponse({ items: [] }, 200, ttl);
  }

  const steamUrl = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(normalized)}&l=english&cc=US`;
  const res = await fetch(steamUrl, {
    headers: { "User-Agent": "CerberusCatalogWorker/1.0" },
  });
  if (!res.ok) {
    return jsonResponse({ error: "Upstream Steam search failed" }, 502);
  }

  const data = (await res.json()) as {
    items?: Array<{ id: number; name: string; tiny_image?: string }>;
  };

  const items = (data.items ?? []).map((item) => ({
    objectId: String(item.id),
    shop: "steam" as const,
    title: item.name,
    coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_600x900.jpg`,
    iconUrl: item.tiny_image ?? null,
  }));

  return jsonResponse({ items }, 200, ttl);
}

async function handleSteamDetails(
  objectId: string,
  ttl: number
): Promise<Response> {
  const steamUrl = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(objectId)}&l=english`;
  const res = await fetch(steamUrl, {
    headers: { "User-Agent": "CerberusCatalogWorker/1.0" },
  });
  if (!res.ok) {
    return jsonResponse({ error: "Upstream Steam details failed" }, 502);
  }

  const payload = (await res.json()) as Record<
    string,
    { success?: boolean; data?: Record<string, unknown> }
  >;
  const entry = payload[objectId];
  if (!entry?.success || !entry.data) {
    return jsonResponse({ error: "Game not found" }, 404);
  }

  return jsonResponse(
    {
      objectId,
      shop: "steam",
      title: entry.data.name ?? "",
      shortDescription: entry.data.short_description ?? "",
      headerImage: entry.data.header_image ?? null,
      developers: entry.data.developers ?? [],
      publishers: entry.data.publishers ?? [],
      releaseDate: entry.data.release_date ?? null,
      raw: entry.data,
    },
    200,
    ttl
  );
}

async function handleSteamAssets(
  objectId: string,
  env: Env,
  ttl: number
): Promise<Response> {
  const base = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(objectId)}`;
  let coverImageUrl = `${base}/library_600x900_2x.jpg`;
  const libraryHeroImageUrl = `${base}/library_hero.jpg`;
  const logoImageUrl = `${base}/logo.png`;

  if (env.STEAMGRIDDB_API_KEY) {
    try {
      const sgdbRes = await fetch(
        `https://www.steamgriddb.com/api/v2/grids/steam/${encodeURIComponent(objectId)}?dimensions=600x900`,
        {
          headers: { Authorization: `Bearer ${env.STEAMGRIDDB_API_KEY}` },
        }
      );
      if (sgdbRes.ok) {
        const sgdb = (await sgdbRes.json()) as {
          data?: Array<{ url?: string }>;
        };
        if (sgdb.data?.[0]?.url) {
          coverImageUrl = sgdb.data[0].url;
        }
      }
    } catch {
      // Fallback to Steam CDN URLs
    }
  }

  return jsonResponse(
    {
      objectId,
      shop: "steam",
      coverImageUrl,
      libraryHeroImageUrl,
      logoImageUrl,
    },
    200,
    ttl
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const url = new URL(request.url);
    const searchTtl = Number(env.CATALOG_CACHE_TTL_SEARCH ?? 21600);
    const detailsTtl = Number(env.CATALOG_CACHE_TTL_DETAILS ?? 86400);
    const assetsTtl = Number(env.CATALOG_CACHE_TTL_ASSETS ?? 604800);

    if (url.pathname === "/health") {
      return jsonResponse({ ok: true, service: "cerberus-catalog" }, 200, 60);
    }

    if (
      url.pathname === "/sources/pc-port.json" ||
      url.pathname === "/sources/exclusive-repacks.json"
    ) {
      return withEdgeCache(request, ctx, searchTtl, async () => {
        const payload = await buildPcPortSourcePayload(env);
        return jsonResponse(payload, 200, searchTtl);
      });
    }

    if (url.pathname === "/sources/master.json") {
      const payload = buildMasterManifestPayload(env);
      return jsonResponse(payload, 200, 300);
    }

    if (url.pathname === "/v1/search") {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      const cacheReq = new Request(
        `${url.origin}/v1/search?q=${encodeURIComponent(q)}`,
        request
      );
      return withEdgeCache(cacheReq, ctx, searchTtl, () =>
        handleSteamSearch(q, searchTtl)
      );
    }

    const assetsMatch = url.pathname.match(
      /^\/v1\/games\/steam\/(\d+)\/assets$/
    );
    if (assetsMatch) {
      return withEdgeCache(request, ctx, assetsTtl, () =>
        handleSteamAssets(assetsMatch[1], env, assetsTtl)
      );
    }

    const detailsMatch = url.pathname.match(/^\/v1\/games\/steam\/(\d+)$/);
    if (detailsMatch) {
      return withEdgeCache(request, ctx, detailsTtl, () =>
        handleSteamDetails(detailsMatch[1], detailsTtl)
      );
    }

    if (url.pathname === "/v1/catalogue/names" && env.CATALOG_NAMES_URL) {
      return withEdgeCache(request, ctx, detailsTtl, async () => {
        const res = await fetch(env.CATALOG_NAMES_URL!);
        if (!res.ok) return jsonResponse({ error: "Names unavailable" }, 502);
        const data = await res.json();
        return jsonResponse(data, 200, detailsTtl);
      });
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};
