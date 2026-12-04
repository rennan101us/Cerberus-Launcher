import { promises as fs } from "node:fs";
import path from "node:path";
import type { ClassicsDisc, EmulatorSystem, SkuRegion } from "@types";
import { readChdLeadingData } from "../chd-reader";
import { readCsoLeadingData } from "../cso-reader";
import { extractDolphinGameId } from "../dolphin-disc-reader";
import { normalize } from "../sku-normalize";
import { parseParamSfoValue } from "../param-sfo";
import { readVerifiedPs3DirectoryTitleId } from "../verified-ps3-directory-title-id";
import { readPs4PkgInfo } from "../../ps4-pkg/ps4-pkg-info";
import { readVerifiedPs3PkgTitleId } from "../verified-ps3-pkg-title-id";
import { extractTitleIdFromIso } from "../verified-ps3-iso-title-id";
import { titleIdFromPs3Directory, titleIdFromPs3File, ISO_SFO_READ_CAP, extractPs12Sku } from "./extract-disc-sku-part-1";

export const extractPs3TitleId = async (
  primaryPath: string
): Promise<string | null> => {
  try {
    const stat = await fs.stat(primaryPath).catch(() => null);
    if (!stat) return null;
    if (stat.isDirectory()) return titleIdFromPs3Directory(primaryPath);
    return titleIdFromPs3File(primaryPath);
  } catch {
    return null;
  }
};

export const extractPs4PkgTitleId = async (
  pkgPath: string
): Promise<string | null> => {
  const info = await readPs4PkgInfo(pkgPath).catch(() => null);
  return info?.kind === "game" && !info.isDeltaPatch
    ? normalize(info.titleId)
    : null;
};

export const extractVerifiedPs3TitleId = async (
  primaryPath: string
): Promise<string | null> => {
  const stat = await fs.stat(primaryPath).catch(() => null);
  if (!stat) return null;

  if (stat.isDirectory())
    return readVerifiedPs3DirectoryTitleId(primaryPath, true);

  if (!stat.isFile()) return null;
  const extension = path.extname(primaryPath).toLowerCase();
  if (extension === ".iso") return extractTitleIdFromIso(primaryPath);
  if (extension === ".pkg") return readVerifiedPs3PkgTitleId(primaryPath);
  return readVerifiedPs3DirectoryTitleId(primaryPath, false);
};

export const PSP_DISC_ID_RE = /[A-Z]{4}[-_ ]?\d{5}/;

export const PSP_SCAN_TAIL_LENGTH = 16;

export const PSP_RAW_SCAN_LIMIT = 16 * 1024 * 1024;

export const PBP_HEADER_SIZE = 0x28;

export const PBP_MAGIC = Buffer.from([0, 0x50, 0x42, 0x50]);

export const PBP_PARAM_SFO_OFFSET_FIELD = 0x08;

export const PBP_ICON0_OFFSET_FIELD = 0x0c;

export const scanChunksForPspDiscId = (chunks: Buffer[]): string | null => {
  let tail = "";
  for (const chunk of chunks) {
    const text = tail + chunk.toString("latin1");
    const match = PSP_DISC_ID_RE.exec(text);
    if (match) return normalize(match[0]);
    tail = text.slice(-PSP_SCAN_TAIL_LENGTH);
  }
  return null;
};

export const extractPspDirectoryDiscId = async (primaryPath: string) => {
  const candidates = [
    path.join(primaryPath, "PSP_GAME", "PARAM.SFO"),
    path.join(primaryPath, "PARAM.SFO"),
  ];
  for (const candidate of candidates) {
    const data = await fs.readFile(candidate).catch(() => null);
    const id = data ? parseParamSfoValue(data, "DISC_ID") : null;
    if (id) return id;
  }
  return null;
};

export const extractPbpDiscId = async (primaryPath: string, fileSize: number) => {
  const file = await fs.open(primaryPath, "r").catch(() => null);
  if (!file) return null;

  try {
    const header = Buffer.alloc(PBP_HEADER_SIZE);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    if (
      bytesRead !== header.length ||
      !header.subarray(0, 4).equals(PBP_MAGIC)
    ) {
      return null;
    }

    const start = header.readUInt32LE(PBP_PARAM_SFO_OFFSET_FIELD);
    const end = Math.min(
      header.readUInt32LE(PBP_ICON0_OFFSET_FIELD),
      start + ISO_SFO_READ_CAP
    );
    if (start >= end || end > fileSize) return null;

    const data = Buffer.alloc(end - start);
    await file.read(data, 0, data.length, start);
    return parseParamSfoValue(data, "DISC_ID");
  } finally {
    await file.close();
  }
};

export const extractCompressedPspDiscId = async (
  primaryPath: string,
  extension: string
) => {
  const data =
    extension === ".cso"
      ? await readCsoLeadingData(primaryPath)
      : await readChdLeadingData(primaryPath);
  return data ? scanChunksForPspDiscId(data.chunks) : null;
};

export const extractRawPspDiscId = async (primaryPath: string, fileSize: number) => {
  const file = await fs.open(primaryPath, "r").catch(() => null);
  if (!file) return null;

  try {
    const data = Buffer.alloc(Math.min(fileSize, PSP_RAW_SCAN_LIMIT));
    const { bytesRead } = await file.read(data, 0, data.length, 0);
    const match = PSP_DISC_ID_RE.exec(
      data.subarray(0, bytesRead).toString("latin1")
    );
    return match ? normalize(match[0]) : null;
  } finally {
    await file.close();
  }
};

export const extractPspDiscId = async (primaryPath: string) => {
  const stat = await fs.stat(primaryPath).catch(() => null);
  if (!stat) return null;
  if (stat.isDirectory()) return extractPspDirectoryDiscId(primaryPath);

  const extension = path.extname(primaryPath).toLowerCase();
  let id: string | null = null;
  if (extension === ".pbp") {
    id = await extractPbpDiscId(primaryPath, stat.size);
  } else if (extension === ".cso" || extension === ".chd") {
    id = await extractCompressedPspDiscId(primaryPath, extension);
  } else {
    id = await extractRawPspDiscId(primaryPath, stat.size);
  }
  if (id) return id;

  const fallback = PSP_DISC_ID_RE.exec(path.basename(primaryPath));
  return fallback ? normalize(fallback[0]) : null;
};

export const extractDiscSku = async (
  primaryPath: string,
  system: EmulatorSystem
): Promise<string | null> => {
  switch (system) {
    case "ps1":
    case "ps2":
      return extractPs12Sku(primaryPath);
    case "ps3":
      return extractPs3TitleId(primaryPath);
    case "ps4":
      return primaryPath.toLowerCase().endsWith(".pkg")
        ? extractPs4PkgTitleId(primaryPath)
        : extractPs3TitleId(primaryPath);
    case "psp":
      return extractPspDiscId(primaryPath);
    case "dolphin":
      return extractDolphinGameId(primaryPath);
  }
};

export const PS4_CONTENT_ID_RE = /^([A-Z])[A-Z]\d{4}[-_]?[A-Z]{4}\d{5}/;

export const PS4_CONTENT_REGIONS: Partial<Record<string, SkuRegion>> = {
  U: "US",
  E: "EU",
  J: "JP",
  K: "KR",
  H: "ASIA",
};

export const extractDiscRegion = async (
  primaryPath: string,
  system: EmulatorSystem
): Promise<SkuRegion | null> => {
  if (system !== "ps4") return null;

  const data = await fs
    .readFile(path.join(primaryPath, "sce_sys", "param.sfo"))
    .catch(() => null);
  const contentId = data ? parseParamSfoValue(data, "CONTENT_ID") : null;
  const prefix = contentId ? PS4_CONTENT_ID_RE.exec(contentId)?.[1] : null;
  return prefix ? (PS4_CONTENT_REGIONS[prefix] ?? null) : null;
};

export const attachDiscRegion = async (
  disc: ClassicsDisc,
  system: EmulatorSystem
): Promise<ClassicsDisc> => {
  const region = await extractDiscRegion(disc.path, system);
  return region ? { ...disc, region } : disc;
};

export const attachDiscRegions = (
  discs: ClassicsDisc[],
  system: EmulatorSystem
): Promise<ClassicsDisc[]> =>
  Promise.all(discs.map((disc) => attachDiscRegion(disc, system)));
