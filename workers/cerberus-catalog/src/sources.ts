export interface CatalogSourcesEnv {
  CATALOG_SOURCES_JSON?: string;
  CATALOG_PC_PORT_SOURCE_JSON?: string;
}

export interface CatalogSourceEntry {
  name: string;
  url: string;
  kind?: string;
  adapter?: string;
}

function parseSourcesFromEnv(raw?: string): CatalogSourceEntry[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as
      | CatalogSourceEntry[]
      | { sources?: CatalogSourceEntry[] };
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.sources)) return parsed.sources;
    return [];
  } catch {
    return [];
  }
}

export async function buildPcPortSourcePayload(
  env: CatalogSourcesEnv
): Promise<Record<string, unknown>> {
  const now = new Date().toISOString();
  if (env.CATALOG_PC_PORT_SOURCE_JSON) {
    try {
      const parsed = JSON.parse(env.CATALOG_PC_PORT_SOURCE_JSON) as Record<
        string,
        unknown
      >;
      if (parsed && typeof parsed === "object") {
        return { updatedAt: now, ...parsed };
      }
    } catch {
      // Fallback to empty generic descriptor
    }
  }

  return {
    schema: "cerberus-pc-port-source/v1",
    sourceType: "pc-port",
    name: "User-Configured PC-Port Source",
    updatedAt: now,
    downloads: [],
  };
}

export function buildMasterManifestPayload(
  env: CatalogSourcesEnv
): Record<string, unknown> {
  return {
    schema: "cerberus-source-manifest/v1",
    name: "Cerberus Master Sources",
    version: "1.0.0",
    updatedAt: new Date().toISOString(),
    sources: parseSourcesFromEnv(env.CATALOG_SOURCES_JSON),
  };
}
