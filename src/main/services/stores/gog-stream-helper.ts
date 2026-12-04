import fs from "node:fs";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import axios from "axios";
import type { DownloadFile } from "@types";
import type { GogInstallerFile } from "./gog-download-types";

export const streamGogFile = async (
  url: string,
  destPath: string,
  signal: AbortSignal,
  onProgress: (bytes: number) => void,
  offset = 0,
  expectedSize = 0
): Promise<number> => {
  await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
  const request = (start: number) =>
    axios.get(url, {
      responseType: "stream",
      signal,
      decompress: false,
      headers: {
        "User-Agent": "CerberusLauncher/1.0",
        "Accept-Encoding": "identity",
        ...(start ? { Range: `bytes=${start}-` } : {}),
      },
      timeout: 30000,
      validateStatus: (status) => status === 200 || status === 206 || status === 416,
    });

  let response = await request(offset);
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    String(response.headers["content-range"] ?? "")
  );
  const canAppend =
    offset > 0 &&
    response.status === 206 &&
    Number(range?.[1]) === offset &&
    Number(range?.[2]) === Number(range?.[3]) - 1 &&
    (!expectedSize || Number(range?.[3]) === expectedSize);
  if (!canAppend && response.status !== 200) {
    response.data.destroy();
    response = await request(0);
    if (response.status !== 200) {
      response.data.destroy();
      throw new Error("GOG did not return a complete file");
    }
  }

  let bytes = canAppend ? offset : 0;
  onProgress(bytes);
  const progress = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      onProgress(bytes);
      callback(null, chunk);
    },
  });
  await pipeline(
    response.data,
    progress,
    fs.createWriteStream(destPath, { flags: canAppend ? "a" : "w" }),
    { signal }
  );
  if (expectedSize > 0 && bytes !== expectedSize) {
    throw new Error(`Incomplete GOG file: expected ${expectedSize} bytes, received ${bytes}`);
  }
  return bytes;
};

interface PartTransfer {
  file: GogInstallerFile;
  index: number;
  existing?: DownloadFile;
  target: string;
  signal: AbortSignal;
  resolveDownlink: (downlink: string, signal: AbortSignal) => Promise<string | null>;
  checkpoint: (part: DownloadFile) => Promise<void>;
  onProgress: (part: DownloadFile) => void;
}

const isFileName = (name: string) =>
  !!name && name !== "." && name !== ".." && !/[/\\\x00]/.test(name);

export const transferGogPart = async ({
  file, index, existing, target, signal, resolveDownlink, checkpoint, onProgress,
}: PartTransfer): Promise<DownloadFile> => {
  const filesMatch = existing && isFileName(existing.path) &&
    (file.name === "installer" || file.name === existing.path) && existing.size === file.size;
  if (filesMatch && existing.completed) {
    const stat = await fs.promises.lstat(path.join(target, existing.path)).catch(() => null);
    if (stat?.isFile() && stat.size === existing.bytesDownloaded) return existing;
  }

  const url = await resolveDownlink(file.downlink, signal);
  signal.throwIfAborted();
  if (!url) throw new Error(`Falha ao resolver URL direta para ${file.name}`);
  const urlName = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
  const name = file.name === "installer"
    ? (path.extname(urlName) ? urlName : `installer-${index + 1}`)
    : file.name;
  if (!isFileName(name)) throw new Error("Nome de arquivo inválido no instalador GOG.");

  const dest = path.join(target, name);
  const stat = await fs.promises.lstat(dest).catch(() => null);
  if (stat && !stat.isFile()) throw new Error("Arquivo de destino GOG inválido.");
  const offset = filesMatch && existing.path === name && stat &&
    (!file.size || stat.size < file.size) ? stat.size : 0;
  const part = { index, path: name, size: file.size, bytesDownloaded: offset, completed: false };
  await checkpoint(part);
  try {
    const bytesDownloaded = await streamGogFile(url, dest, signal, (bytes) => {
      onProgress({ ...part, bytesDownloaded: bytes });
    }, offset, file.size);
    return { ...part, bytesDownloaded, completed: true };
  } catch (error) {
    const written = await fs.promises.lstat(dest).catch(() => null);
    onProgress({ ...part, bytesDownloaded: written?.size ?? 0 });
    throw error;
  }
};
