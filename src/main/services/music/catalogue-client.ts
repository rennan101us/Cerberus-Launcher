export type CatalogueRequest = (
  path: string,
  params?: Record<string, string>
) => Promise<Record<string, unknown>>;

export function createCatalogueClient(
  fetcher: typeof fetch = fetch,
  spacingMs = 1100
): CatalogueRequest {
  let queue: Promise<unknown> = Promise.resolve();
  let lastRequest = 0;
  return async (path, params = {}) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const task = queue
        .catch(() => {})
        .then(async () => {
          const wait = Math.max(0, spacingMs - (Date.now() - lastRequest));
          if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
          lastRequest = Date.now();
          const url = new URL(`https://musicbrainz.org/ws/2/${path}`);
          url.search = new URLSearchParams({
            ...params,
            fmt: "json",
          }).toString();
          const response = await fetcher(url, {
            headers: {
              "User-Agent": "CerberusLauncher/0.1.0 (desktop music catalogue)",
              Accept: "application/json",
            },
            signal: AbortSignal.timeout(15000),
          });
          if (!response.ok)
            throw new Error(`Catálogo indisponível (HTTP ${response.status}).`);
          return (await response.json()) as Record<string, unknown>;
        });
      queue = task;
      try {
        return await task;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
    throw new Error("Não foi possível carregar o catálogo.");
  };
}

export const catalogueRequest = createCatalogueClient();

export async function collectCataloguePages<T extends { id: string }>(
  request: CatalogueRequest,
  resource: string,
  params: Record<string, string>,
  key: string,
  countKey: string
): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let expected: number | undefined;
  do {
    const data = await request(resource, {
      ...params,
      limit: "100",
      offset: String(items.length),
    });
    const page = data[key];
    if (!Array.isArray(page) || typeof data[countKey] !== "number")
      throw new Error("O catálogo não confirmou a quantidade de itens.");
    const total = data[countKey] as number;
    if (expected !== undefined && expected !== total)
      throw new Error(
        "O catálogo mudou durante a leitura. Atualize para carregar novamente."
      );
    expected = total;
    if (!page.length && items.length < expected)
      throw new Error(
        "O catálogo retornou uma página incompleta. Tente novamente."
      );
    for (const entry of page as T[]) {
      if (!entry.id || seen.has(entry.id))
        throw new Error("O catálogo repetiu uma página de resultados.");
      seen.add(entry.id);
      items.push(entry);
    }
  } while (expected === undefined || items.length < expected);
  if (items.length !== expected)
    throw new Error(
      "A contagem do catálogo não corresponde aos itens carregados."
    );
  return items;
}
