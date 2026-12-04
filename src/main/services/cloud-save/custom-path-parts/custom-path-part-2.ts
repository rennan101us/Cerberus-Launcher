import type { CloudSaveCustomPathPlatform } from "@types";
import { normalizeAbsolutePath, trimTrailingForwardSeparators, CLOUD_SAVE_CUSTOM_PATH_PREFIX, PLATFORM_MARKERS } from "./custom-path-part-1";
import type { CloudSaveCustomPathContext, PortablePathToken } from "./custom-path-part-1";

export const portableTokenRoots = (
  context: CloudSaveCustomPathContext
): Array<[PortablePathToken, string]> => {
  const roots: Array<[PortablePathToken, string | undefined]> =
    context.platform === "windows"
      ? [
          ["<winAppData>", context.appDataDir],
          ["<winLocalAppData>", context.localAppDataDir],
          ["<winDocuments>", context.documentsDir],
          ["<base>", context.installDir],
          ["<root>", context.storeRoot],
          ["<home>", context.homeDir],
        ]
      : [
          ["<xdgData>", context.xdgDataDir],
          ["<xdgConfig>", context.xdgConfigDir],
          ["<base>", context.installDir],
          ["<root>", context.storeRoot],
          ["<home>", context.homeDir],
        ];

  return roots
    .filter((entry): entry is [PortablePathToken, string] => Boolean(entry[1]))
    .map(([token, root]): [PortablePathToken, string] => [
      token,
      normalizeAbsolutePath(root, context.platform),
    ])
    .sort((left, right) => right[1].length - left[1].length);
};

export const allowedPortableTokens = (
  platform: CloudSaveCustomPathPlatform
): PortablePathToken[] =>
  platform === "windows"
    ? [
        "<winAppData>",
        "<winLocalAppData>",
        "<winDocuments>",
        "<base>",
        "<root>",
        "<home>",
      ]
    : ["<xdgData>", "<xdgConfig>", "<base>", "<root>", "<home>"];

export const splitPortablePath = (
  value: string,
  platform: CloudSaveCustomPathPlatform
) => {
  const token = allowedPortableTokens(platform).find((candidate) =>
    value.startsWith(candidate)
  );
  if (!token) return null;

  const suffix = value.slice(token.length);
  if (suffix && !suffix.startsWith("/")) {
    throw new Error("cloud_save_custom_path_invalid");
  }
  return { token, suffix };
};

export const assertSafeRelativeSegments = (
  relativePath: string,
  platform: CloudSaveCustomPathPlatform
) => {
  if (!relativePath) return;
  const segments = relativePath.replace(/^\/+/, "").split("/");
  if (
    segments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        (segment.includes("<") && segment !== "<storeUserId>") ||
        (segment.includes(">") && segment !== "<storeUserId>") ||
        (platform === "windows" && segment.includes(":"))
    )
  ) {
    throw new Error("cloud_save_custom_path_invalid");
  }
};

export const assertPortablePath = (
  portablePath: string,
  platform: CloudSaveCustomPathPlatform
) => {
  const parsed = splitPortablePath(portablePath, platform);
  if (!parsed) throw new Error("cloud_save_custom_path_invalid");
  if (
    portablePath.includes("\\") ||
    portablePath.includes("\0") ||
    [...portablePath].some((character) => character.codePointAt(0)! <= 31) ||
    /[*?[\]{}]/u.test(portablePath)
  ) {
    throw new Error("cloud_save_custom_path_invalid");
  }
  assertSafeRelativeSegments(parsed.suffix, platform);
  return parsed;
};

export const assertSafeSegments = (
  absolutePath: string,
  platform: CloudSaveCustomPathPlatform
) => {
  if (
    absolutePath.includes("\0") ||
    [...absolutePath].some((character) => character.codePointAt(0)! <= 31) ||
    absolutePath.includes("<") ||
    absolutePath.includes(">") ||
    /[*?[\]{}]/u.test(absolutePath)
  ) {
    throw new Error("cloud_save_custom_path_invalid");
  }

  const pathWithoutRoot =
    platform === "windows" ? absolutePath.slice(3) : absolutePath.slice(1);
  assertSafeRelativeSegments(pathWithoutRoot, platform);
};

export const assertAbsolutePath = (
  absolutePath: string,
  platform: CloudSaveCustomPathPlatform
) => {
  if (platform === "windows") {
    if (
      !/^[A-Z]:\/.+/u.test(absolutePath) ||
      absolutePath.startsWith("//") ||
      absolutePath.startsWith("\\\\") ||
      absolutePath.startsWith("//?/")
    ) {
      throw new Error("cloud_save_custom_path_must_be_local_absolute");
    }
  } else if (!absolutePath.startsWith("/") || absolutePath.startsWith("//")) {
    throw new Error("cloud_save_custom_path_must_be_local_absolute");
  }

  assertSafeSegments(absolutePath, platform);
};

export const pathKey = (value: string, platform: CloudSaveCustomPathPlatform) => {
  const normalized = normalizeAbsolutePath(value, platform);
  return platform === "linux" ? normalized : normalized.toLowerCase();
};

export const isSameOrChildPath = (
  candidate: string,
  root: string,
  platform: CloudSaveCustomPathPlatform
) => {
  const candidateKey = pathKey(candidate, platform);
  const rootKey = pathKey(root, platform);
  return (
    candidateKey === rootKey ||
    candidateKey.startsWith(`${trimTrailingForwardSeparators(rootKey)}/`)
  );
};

export const portablePathFromAbsolute = (
  absolutePath: string,
  context: CloudSaveCustomPathContext
) => {
  for (const [token, root] of portableTokenRoots(context)) {
    if (!isSameOrChildPath(absolutePath, root, context.platform)) continue;
    const suffix = absolutePath.slice(root.length);
    const portable = `${token}${suffix}`;
    const storeUserIds = new Set(context.storeUserIds ?? []);
    const segments = portable.split("/");
    const storeUserIndex = segments.findIndex((segment) =>
      storeUserIds.has(segment)
    );
    if (storeUserIndex >= 0) segments[storeUserIndex] = "<storeUserId>";
    return segments.join("/");
  }
  return absolutePath;
};

export const getLegacyCloudSaveCustomPathPathHint = (rawPath: string) => {
  if (!rawPath.startsWith(CLOUD_SAVE_CUSTOM_PATH_PREFIX)) return null;

  const encoded = rawPath.slice(CLOUD_SAVE_CUSTOM_PATH_PREFIX.length);
  const platformEntry = (
    Object.entries(PLATFORM_MARKERS) as Array<
      [CloudSaveCustomPathPlatform, string]
    >
  ).find(([, marker]) => encoded.startsWith(marker));
  if (!platformEntry) return null;

  const [platform, marker] = platformEntry;
  const encodedPath = encoded.slice(marker.length);
  if (!encodedPath || encodedPath.startsWith("<")) return null;

  try {
    const normalizedPath = normalizeAbsolutePath(encodedPath, platform);
    assertAbsolutePath(normalizedPath, platform);
    return `${CLOUD_SAVE_CUSTOM_PATH_PREFIX}${marker}${normalizedPath}` ===
      rawPath
      ? normalizedPath
      : null;
  } catch {
    return null;
  }
};

export const isLegacyCloudSaveCustomPathRawPath = (rawPath: string) =>
  getLegacyCloudSaveCustomPathPathHint(rawPath) !== null;

export const portableWindowsProfilePath = (profilePath: string) => {
  const suffix = profilePath.startsWith("/") ? profilePath : `/${profilePath}`;
  if (/^\/AppData\/Roaming(?:\/|$)/i.test(suffix)) {
    return suffix.replace(/^\/AppData\/Roaming/i, "<winAppData>");
  }
  if (/^\/Application Data(?:\/|$)/i.test(suffix)) {
    return suffix.replace(/^\/Application Data/i, "<winAppData>");
  }
  if (/^\/AppData\/Local(?:\/|$)/i.test(suffix)) {
    return suffix.replace(/^\/AppData\/Local/i, "<winLocalAppData>");
  }
  if (/^\/Local Settings\/Application Data(?:\/|$)/i.test(suffix)) {
    return suffix.replace(
      /^\/Local Settings\/Application Data/i,
      "<winLocalAppData>"
    );
  }
  if (/^\/(?:Documents|My Documents)(?:\/|$)/i.test(suffix)) {
    return suffix.replace(/^\/(?:Documents|My Documents)/i, "<winDocuments>");
  }
  return `<home>${suffix === "/" ? "" : suffix}`;
};
