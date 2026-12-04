import fs from "node:fs";
import path from "node:path";
import { Ps4PkgError, readPs4PkgInfoFromFd } from "../ps4-pkg-info";
import { listPs4PkgFiles, writeSystemEntries } from "./ps4-pkg-extract-part-2";
import type { PfsFile, Ps4PkgExtractShard, Ps4PkgExtractOptions } from "./ps4-pkg-extract-part-1";

export const pickShard = (files: PfsFile[], shard: Ps4PkgExtractShard) => {
  if (shard.count <= 1) return files;
  const loads = new Array<number>(shard.count).fill(0);
  const picked: PfsFile[] = [];
  const bySize = files
    .map((file, order) => ({ file, order }))
    .sort((a, b) => b.file.inode.size - a.file.inode.size || a.order - b.order);
  for (const { file } of bySize) {
    const lightest = loads.indexOf(Math.min(...loads));
    loads[lightest] += file.inode.size;
    if (lightest === shard.index) picked.push(file);
  }
  return picked;
};

export const extractPs4Pkg = ({
  pkgPath,
  outputDirectory,
  onProgress,
  keys,
  shard = { index: 0, count: 1 },
}: Ps4PkgExtractOptions) => {
  const fd = fs.openSync(pkgPath, "r");
  try {
    const info = readPs4PkgInfoFromFd(fd);
    if (info.isDeltaPatch) {
      throw new Ps4PkgError(
        "unsupported_pkg",
        "Delta patches are not supported"
      );
    }

    const { dk3, tree, files, directories } = listPs4PkgFiles(fd, info, keys);
    const pkgBytes = files.reduce((sum, file) => sum + file.inode.size, 0);
    const shardFiles = pickShard(files, shard);
    const totalBytes = shardFiles.reduce(
      (sum, file) => sum + file.inode.size,
      0
    );
    let writtenBytes = 0;
    onProgress?.({ writtenBytes, totalBytes, pkgBytes });

    fs.mkdirSync(outputDirectory, { recursive: true });
    if (shard.index === 0) {
      writeSystemEntries(fd, info, dk3, path.join(outputDirectory, "sce_sys"));
    }
    for (const directory of directories) {
      fs.mkdirSync(path.join(outputDirectory, directory), { recursive: true });
    }

    for (const file of shardFiles) {
      const target = path.join(outputDirectory, file.relativePath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      tree.copyFile(file, target, (count) => {
        writtenBytes += count;
        onProgress?.({ writtenBytes, totalBytes, pkgBytes });
      });
    }

    return { info, totalBytes, fileCount: shardFiles.length };
  } finally {
    fs.closeSync(fd);
  }
};
