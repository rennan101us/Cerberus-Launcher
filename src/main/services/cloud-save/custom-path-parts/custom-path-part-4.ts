import fs from "node:fs/promises";
import path from "node:path";
import type { CloudSaveCustomPath, CloudSaveCustomPathPlatform } from "@types";
import { resolveNativePortablePath, resolveWindowsPortablePathInWine, getCustomPathPlatform, parseEncodedCustomPath, assertNotProtected, portableWindowsPathFromWineAbsolute, selectedStoreUserId } from "./custom-path-part-3";
import { getCurrentCloudSaveCustomPathContext, CLOUD_SAVE_CUSTOM_PATH_PREFIX, PLATFORM_MARKERS, normalizeAbsolutePath, CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER } from "./custom-path-part-1";
import { assertAbsolutePath, isSameOrChildPath, portablePathFromAbsolute } from "./custom-path-part-2";
import type { CloudSaveCustomPathContext } from "./custom-path-part-1";

export const resolveDecodedCustomPath = (
  platform: CloudSaveCustomPathPlatform,
  normalizedEncodedPath: string,
  normalizedPath: string | null,
  portable: boolean,
  context: CloudSaveCustomPathContext
) => {
  if (platform === context.platform) {
    return portable
      ? resolveNativePortablePath(normalizedEncodedPath, context)
      : normalizedPath!;
  }
  if (
    platform !== "windows" ||
    context.platform !== "linux" ||
    !context.windowsCompatibility
  ) {
    throw new Error("cloud_save_custom_path_foreign_platform");
  }
  if (!portable) {
    throw new Error("cloud_save_custom_path_non_portable");
  }
  return resolveWindowsPortablePathInWine(normalizedEncodedPath, context);
};

export const decodeCloudSaveCustomPath = (
  rawPath: string,
  context = getCurrentCloudSaveCustomPathContext()
): CloudSaveCustomPath => {
  if (!rawPath.startsWith(CLOUD_SAVE_CUSTOM_PATH_PREFIX)) {
    throw new Error("cloud_save_custom_path_invalid_prefix");
  }

  const encoded = rawPath.slice(CLOUD_SAVE_CUSTOM_PATH_PREFIX.length);
  const platform = getCustomPathPlatform(encoded);
  if (!platform) throw new Error("cloud_save_custom_path_invalid_platform");
  const marker = PLATFORM_MARKERS[platform];
  const encodedPath = encoded.slice(marker.length);
  const { normalizedEncodedPath, normalizedPath, portable } =
    parseEncodedCustomPath(rawPath, encodedPath, platform);
  const decodedPath = resolveDecodedCustomPath(
    platform,
    normalizedEncodedPath,
    normalizedPath,
    portable,
    context
  );
  assertAbsolutePath(decodedPath, context.platform);
  assertNotProtected(decodedPath, context.platform, context);

  const canonicalRawPath = `${CLOUD_SAVE_CUSTOM_PATH_PREFIX}${marker}${normalizedEncodedPath}`;
  if (canonicalRawPath !== rawPath) {
    throw new Error("cloud_save_custom_path_not_canonical");
  }

  const storeUserId = normalizedEncodedPath.includes("<storeUserId>")
    ? (context.preferredStoreUserId ?? context.storeUserIds?.[0])
    : undefined;
  return {
    rawPath,
    path: decodedPath,
    platform,
    ...(storeUserId ? { storeUserId } : {}),
  };
};

export const tryDecodeCloudSaveCustomPath = (rawPath: string) => {
  try {
    return decodeCloudSaveCustomPath(rawPath);
  } catch {
    return null;
  }
};

export const encodeCloudSaveCustomPath = (
  absolutePath: string,
  context = getCurrentCloudSaveCustomPathContext()
): CloudSaveCustomPath => {
  const platform = context.platform;
  const normalizedPath = normalizeAbsolutePath(absolutePath, platform);
  assertAbsolutePath(normalizedPath, platform);
  assertNotProtected(normalizedPath, platform, context);
  const portableWinePath = portableWindowsPathFromWineAbsolute(
    normalizedPath,
    context
  );
  const insideActiveWinePrefix =
    context.platform === "linux" &&
    context.windowsCompatibility &&
    context.winePrefixPath &&
    isSameOrChildPath(normalizedPath, context.winePrefixPath, "linux");
  const portableWindowsHostPath =
    context.platform === "linux" &&
    context.windowsCompatibility &&
    ((context.installDir &&
      isSameOrChildPath(normalizedPath, context.installDir, "linux")) ||
      (context.storeRoot &&
        isSameOrChildPath(normalizedPath, context.storeRoot, "linux")))
      ? portablePathFromAbsolute(normalizedPath, context)
      : null;
  if (
    insideActiveWinePrefix &&
    !portableWinePath &&
    !portableWindowsHostPath?.startsWith("<base>") &&
    !portableWindowsHostPath?.startsWith("<root>")
  ) {
    throw new Error(
      context.wineUserProfilePath
        ? "cloud_save_custom_path_non_portable"
        : "cloud_save_custom_path_wine_profile_unavailable"
    );
  }
  if (
    portableWinePath ||
    portableWindowsHostPath?.startsWith("<base>") ||
    portableWindowsHostPath?.startsWith("<root>")
  ) {
    const portablePath =
      portableWinePath ?? (portableWindowsHostPath as string);
    const rawPath = `${CLOUD_SAVE_CUSTOM_PATH_PREFIX}${PLATFORM_MARKERS.windows}${portablePath}`;
    const storeUserId = selectedStoreUserId(normalizedPath, context);
    const decoded = decodeCloudSaveCustomPath(rawPath, {
      ...context,
      preferredStoreUserId: storeUserId,
    });
    return {
      ...decoded,
      path: normalizedPath,
      ...(storeUserId ? { storeUserId } : {}),
    };
  }
  const portablePath = portablePathFromAbsolute(normalizedPath, context);
  const encodedPath = portablePath.startsWith("<")
    ? portablePath
    : `${CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER}${portablePath}`;
  const storeUserId = selectedStoreUserId(normalizedPath, context);
  const decoded = decodeCloudSaveCustomPath(
    `${CLOUD_SAVE_CUSTOM_PATH_PREFIX}${PLATFORM_MARKERS[platform]}${encodedPath}`,
    { ...context, preferredStoreUserId: storeUserId }
  );
  return {
    ...decoded,
    ...(storeUserId ? { storeUserId } : {}),
  };
};

export const bindCloudSaveCustomPathToLocalPath = (
  rawPath: string,
  localPath: string,
  context = getCurrentCloudSaveCustomPathContext()
) => {
  if (!rawPath.startsWith(CLOUD_SAVE_CUSTOM_PATH_PREFIX)) {
    throw new Error("cloud_save_custom_path_invalid_prefix");
  }
  const normalizedPath = normalizeAbsolutePath(localPath, context.platform);
  const localBinding = encodeCloudSaveCustomPath(normalizedPath, context);
  return {
    rawPath,
    path: normalizedPath,
    platform: localBinding.platform,
    ...(localBinding.storeUserId
      ? { storeUserId: localBinding.storeUserId }
      : {}),
  };
};

export const findExistingCustomPathAncestor = async (
  customPath: string,
  platform: CloudSaveCustomPathPlatform
) => {
  const pathApi = platform === "windows" ? path.win32 : path.posix;
  let existing = customPath;
  for (;;) {
    try {
      await fs.lstat(existing);
      return existing;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = pathApi.dirname(existing);
      if (parent === existing) {
        throw new Error("cloud_save_custom_path_parent_unavailable");
      }
      existing = parent;
    }
  }
};

export const getCanonicalAllowedWineRoots = async (
  customPath: CloudSaveCustomPath,
  context: CloudSaveCustomPathContext
) => {
  if (
    context.platform !== "linux" ||
    customPath.platform !== "windows" ||
    !context.windowsCompatibility
  ) {
    return [];
  }

  const roots = [context.homeDir, context.winePrefixPath].filter(
    (root): root is string => Boolean(root)
  );
  return Promise.all(roots.map((root) => fs.realpath(root).catch(() => root)));
};
