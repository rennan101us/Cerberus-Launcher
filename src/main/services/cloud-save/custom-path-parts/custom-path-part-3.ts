import path from "node:path";
import type { CloudSaveCustomPathPlatform } from "@types";
import { normalizeAbsolutePath, PLATFORM_MARKERS, CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER, trimTrailingSeparators } from "./custom-path-part-1";
import { isSameOrChildPath, portableWindowsProfilePath, splitPortablePath, assertPortablePath, portableTokenRoots, pathKey, isLegacyCloudSaveCustomPathRawPath, assertAbsolutePath } from "./custom-path-part-2";
import type { CloudSaveCustomPathContext, PortablePathToken } from "./custom-path-part-1";

export const portableWindowsPathFromWineAbsolute = (
  absolutePath: string,
  context: CloudSaveCustomPathContext
) => {
  if (
    context.platform !== "linux" ||
    !context.windowsCompatibility ||
    !context.wineUserProfilePath
  ) {
    return null;
  }

  const profilePath = normalizeAbsolutePath(
    context.wineUserProfilePath,
    "linux"
  );
  if (!isSameOrChildPath(absolutePath, profilePath, "linux")) return null;
  const relative = absolutePath.slice(profilePath.length).replace(/^\/+/, "");
  return portableWindowsProfilePath(relative);
};

export const selectedStoreUserId = (
  absolutePath: string,
  context: CloudSaveCustomPathContext
) => {
  const segments = new Set(absolutePath.split("/"));
  return context.storeUserIds?.find((id) => segments.has(id));
};

export const resolveNativePortablePath = (
  portablePath: string,
  context: CloudSaveCustomPathContext
) => {
  const parsed = splitPortablePath(portablePath, context.platform);
  if (!parsed) return portablePath;

  assertPortablePath(portablePath, context.platform);

  const root = portableTokenRoots(context).find(
    ([token]) => token === parsed.token
  )?.[1];
  if (!root) throw new Error("cloud_save_custom_path_token_unavailable");
  const storeUserId = context.preferredStoreUserId ?? context.storeUserIds?.[0];
  if (parsed.suffix.includes("<storeUserId>") && !storeUserId) {
    throw new Error("cloud_save_custom_path_store_user_unavailable");
  }
  return normalizeAbsolutePath(
    `${root}${parsed.suffix}`.replaceAll(
      "<storeUserId>",
      storeUserId ?? "<storeUserId>"
    ),
    context.platform
  );
};

export const resolveWindowsPortablePathInWine = (
  portablePath: string,
  context: CloudSaveCustomPathContext
) => {
  if (context.platform !== "linux" || !context.windowsCompatibility) {
    throw new Error("cloud_save_custom_path_foreign_platform");
  }
  if (!context.winePrefixPath) {
    throw new Error("cloud_save_custom_path_wine_prefix_unavailable");
  }
  if (!context.wineUserProfilePath) {
    throw new Error("cloud_save_custom_path_wine_profile_unavailable");
  }

  if (!splitPortablePath(portablePath, "windows")) {
    throw new Error("cloud_save_custom_path_non_portable");
  }
  const parsed = assertPortablePath(portablePath, "windows");
  const wineHome = normalizeAbsolutePath(context.wineUserProfilePath, "linux");
  const roots: Record<PortablePathToken, string | undefined> = {
    "<home>": wineHome,
    "<base>": context.installDir,
    "<root>": context.storeRoot,
    "<storeUserId>": undefined,
    "<winAppData>": path.posix.join(wineHome, "AppData", "Roaming"),
    "<winLocalAppData>": path.posix.join(wineHome, "AppData", "Local"),
    "<winDocuments>": path.posix.join(wineHome, "Documents"),
    "<xdgData>": undefined,
    "<xdgConfig>": undefined,
  };
  const root = roots[parsed.token];
  if (!root) throw new Error("cloud_save_custom_path_token_unavailable");
  const storeUserId = context.preferredStoreUserId ?? context.storeUserIds?.[0];
  if (parsed.suffix.includes("<storeUserId>") && !storeUserId) {
    throw new Error("cloud_save_custom_path_store_user_unavailable");
  }
  return normalizeAbsolutePath(
    `${root}${parsed.suffix}`.replaceAll(
      "<storeUserId>",
      storeUserId ?? "<storeUserId>"
    ),
    "linux"
  );
};

export const protectedRoots = (
  platform: CloudSaveCustomPathPlatform,
  absolutePath: string
): string[] => {
  if (platform === "windows") {
    const drive = absolutePath.slice(0, 2);
    return [
      `${drive}/Windows`,
      `${drive}/Program Files`,
      `${drive}/Program Files (x86)`,
      `${drive}/ProgramData`,
      process.env.SystemRoot,
      process.env.WINDIR,
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.ProgramData,
    ]
      .filter((value): value is string => Boolean(value))
      .map((value) => normalizeAbsolutePath(value, platform));
  }

  const unixRoots = [
    "/bin",
    "/boot",
    "/dev",
    "/etc",
    "/lib",
    "/lib64",
    "/proc",
    "/root",
    "/run",
    "/sbin",
    "/sys",
    "/usr",
  ];
  if (platform === "mac") {
    unixRoots.push("/Applications", "/Library", "/System", "/private");
  }
  return unixRoots;
};

export const assertNotProtected = (
  absolutePath: string,
  platform: CloudSaveCustomPathPlatform,
  context?: CloudSaveCustomPathContext
) => {
  const isKnownGameLocation =
    (context?.installDir &&
      isSameOrChildPath(absolutePath, context.installDir, platform)) ||
    (context?.storeRoot &&
      pathKey(absolutePath, platform) !==
        pathKey(context.storeRoot, platform) &&
      isSameOrChildPath(absolutePath, context.storeRoot, platform));
  if (isKnownGameLocation) return;
  const isFilesystemRoot =
    platform === "windows"
      ? /^[A-Z]:\/$/u.test(absolutePath)
      : absolutePath === "/";
  if (
    isFilesystemRoot ||
    protectedRoots(platform, absolutePath).some((root) =>
      isSameOrChildPath(absolutePath, root, platform)
    )
  ) {
    throw new Error("cloud_save_custom_path_protected");
  }
};

export const getCustomPathPlatform = (encoded: string) =>
  (
    Object.entries(PLATFORM_MARKERS) as Array<
      [CloudSaveCustomPathPlatform, string]
    >
  ).find(([, marker]) => encoded.startsWith(marker))?.[0];

export const getInvalidCustomPathError = (rawPath: string) => {
  if (isLegacyCloudSaveCustomPathRawPath(rawPath)) {
    return "cloud_save_custom_path_legacy";
  }
  return "cloud_save_custom_path_invalid";
};

export const parseEncodedCustomPath = (
  rawPath: string,
  encodedPath: string,
  platform: CloudSaveCustomPathPlatform
) => {
  const explicitAbsolutePath = encodedPath.startsWith(
    CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER
  )
    ? encodedPath.slice(CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER.length)
    : null;
  const portable =
    explicitAbsolutePath === null
      ? splitPortablePath(encodedPath, platform)
      : null;
  if (!portable && explicitAbsolutePath === null) {
    throw new Error(getInvalidCustomPathError(rawPath));
  }

  const normalizedPath =
    explicitAbsolutePath === null
      ? null
      : normalizeAbsolutePath(explicitAbsolutePath, platform);
  if (portable) {
    const normalizedEncodedPath = `${portable.token}${trimTrailingSeparators(
      portable.suffix,
      platform
    )}`;
    assertPortablePath(normalizedEncodedPath, platform);
    return { normalizedEncodedPath, normalizedPath, portable: true };
  }

  assertAbsolutePath(normalizedPath!, platform);
  return {
    normalizedEncodedPath: `${CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER}${normalizedPath}`,
    normalizedPath,
    portable: false,
  };
};
