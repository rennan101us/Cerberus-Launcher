import { runDownloadQueue } from "../download-work-queue.js";
import fs from "node:fs";
import { markSavedRange, missingRanges, rangeResourceId, readRangeState, removeRangeState, saveRangeState, type RangeDownloadState } from "../range-download-state.js";
import { PARALLEL_RANGE_SIZE, PARALLEL_RANGE_COUNT, getStrongRangeValidator, ParallelRangeUnsupportedError, MAX_PARALLEL_CONNECTIONS, getRangeTotal, ParallelRangeHttpStatusError, RANGE_CHECKPOINT_INTERVAL_MS } from "./parallel-range-part-1";
import type { ParallelRangeDownloadOptions, ByteRange } from "./parallel-range-part-1";

export async function downloadParallelRanges({
  url,
  headers,
  firstResponse,
  filePath,
  startByte,
  total,
  rangeSize = PARALLEL_RANGE_SIZE,
  connectionCount = PARALLEL_RANGE_COUNT,
  maxRanges = Infinity,
  resourceId,
  signal,
  abort,
  beforeChunk,
  beforeComplete,
  afterChunk,
  onReadPending,
}: ParallelRangeDownloadOptions): Promise<boolean> {
  const validator = getStrongRangeValidator(firstResponse);
  if (!validator) {
    await firstResponse.body?.cancel();
    throw new ParallelRangeUnsupportedError(
      "The download server did not provide a byte-range validator"
    );
  }
  const saved = readRangeState(filePath);
  if (
    saved &&
    (saved.total !== total ||
      saved.validator !== validator ||
      saved.resourceId !== rangeResourceId(resourceId))
  ) {
    await firstResponse.body?.cancel();
    throw new Error(
      "The download resource changed. Keeping the saved partial file."
    );
  }
  if (
    !Number.isSafeInteger(rangeSize) ||
    rangeSize <= 0 ||
    !Number.isSafeInteger(connectionCount) ||
    connectionCount < 1 ||
    connectionCount > MAX_PARALLEL_CONNECTIONS ||
    !(
      maxRanges === Infinity ||
      (Number.isSafeInteger(maxRanges) && maxRanges > 0)
    )
  ) {
    await firstResponse.body?.cancel();
    throw new Error("Invalid parallel download limits");
  }
  const state: RangeDownloadState = saved ?? {
    version: 1,
    total,
    validator,
    resourceId: rangeResourceId(resourceId),
    ranges: startByte > 0 ? [[0, startByte]] : [],
  };
  const jobs: ByteRange[] = [];
  for (const [start, end] of missingRanges(state)) {
    for (let offset = start; offset < end && jobs.length < maxRanges; ) {
      const next = Math.min(offset + rangeSize, end);
      jobs.push({ start: offset, end: next - 1 });
      offset = next;
    }
    if (jobs.length >= maxRanges) break;
  }
  const file = await fs.promises.open(filePath, "r+");
  let lastCheckpoint = Date.now();
  let checkpoint: Promise<void> = Promise.resolve();
  const persist = (): Promise<void> => {
    // Snapshot before sync so the map never claims bytes that sync did not see.
    const snapshot = {
      ...state,
      ranges: state.ranges.map(([start, end]): [number, number] => [
        start,
        end,
      ]),
    };
    checkpoint = checkpoint.then(async () => {
      await file.sync();
      await saveRangeState(filePath, snapshot);
    });
    return checkpoint;
  };
  let nextJob = 0;
  let firstUsed = false;
  const runRange = async (range: ByteRange): Promise<void> => {
    signal.throwIfAborted();
    let response: Response;
    const probeTotal = getRangeTotal(firstResponse, range.start, range.end);
    if (!firstUsed && probeTotal === total) {
      firstUsed = true;
      response = firstResponse;
    } else {
      onReadPending(range.start, true);
      try {
        response = await fetch(url, {
          headers: {
            ...headers,
            Range: `bytes=${range.start}-${range.end}`,
            "If-Range": validator,
          },
          signal,
        });
      } finally {
        onReadPending(range.start, false);
      }
    }
    if (
      getRangeTotal(response, range.start, range.end) !== total ||
      getStrongRangeValidator(response) !== validator
    ) {
      await response.body?.cancel();
      if (response.status >= 400) {
        throw new ParallelRangeHttpStatusError(
          response.status,
          response.headers.get("retry-after")
        );
      }
      throw new ParallelRangeUnsupportedError(
        "The download server stopped serving matching byte ranges"
      );
    }
    if (!response.body) throw new Error("Range response body is null");
    const reader = response.body.getReader();
    let received = 0;
    const writeChunk = async (
      chunk: Uint8Array,
      written = 0
    ): Promise<void> => {
      if (written === chunk.length) return;
      const offset = range.start + received;
      const result = await file.write(
        chunk,
        written,
        chunk.length - written,
        offset
      );
      if (!result.bytesWritten)
        throw new Error("Could not write the downloaded byte range");
      markSavedRange(state, offset, offset + result.bytesWritten);
      received += result.bytesWritten;
      afterChunk(result.bytesWritten);
      return writeChunk(chunk, written + result.bytesWritten);
    };
    try {
      const chunks: AsyncIterable<Uint8Array> = {
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            onReadPending(range.start, true);
            try {
              return await reader.read();
            } finally {
              onReadPending(range.start, false);
            }
          },
        }),
      };
      for await (const chunk of chunks) {
        if (received + chunk.length > range.end - range.start + 1) {
          throw new ParallelRangeUnsupportedError(
            "The server sent more data than the requested byte range"
          );
        }
        await beforeChunk(chunk.length);
        signal.throwIfAborted();
        await writeChunk(chunk);
        if (Date.now() - lastCheckpoint >= RANGE_CHECKPOINT_INTERVAL_MS) {
          lastCheckpoint = Date.now();
          await persist();
        }
        signal.throwIfAborted();
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    if (received !== range.end - range.start + 1) {
      const error = new Error(
        "Byte range ended before its expected size"
      ) as Error & { retryable: boolean };
      error.retryable = true;
      throw error;
    }
  };
  const worker = () =>
    runDownloadQueue(() => {
      const job = jobs[nextJob++];
      return job ? runRange(job) : undefined;
    }, signal);
  let workers: Promise<void>[] = [];
  try {
    await persist();
    workers = Array.from(
      { length: Math.min(connectionCount, jobs.length) },
      () => worker()
    );
    try {
      await Promise.all(workers);
    } catch (error) {
      abort();
      await Promise.allSettled(workers);
      throw error;
    }
    return missingRanges(state).length === 0;
  } finally {
    try {
      await persist();
    } finally {
      await file.close();
      if (!firstUsed) await firstResponse.body?.cancel().catch(() => undefined);
    }
    if (missingRanges(state).length === 0) {
      await beforeComplete?.();
      removeRangeState(filePath);
    }
  }
}
