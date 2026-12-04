export interface ResumeAction {
  flags: "a" | "w";
  skipBytes: number;
  restart: boolean;
  rangeIgnored: boolean;
}

export function resolveResumeAction(input: {
  startByte: number;
  status: number;
  partialStart: number | null;
}): ResumeAction {
  if (input.startByte <= 0) {
    return { flags: "w", skipBytes: 0, restart: false, rangeIgnored: false };
  }

  // Server ignored the Range request and is resending the whole file. Keep the
  // partial and discard the prefix we already hold; this converges even on
  // hosts that never honor Range, without throwing away downloaded progress.
  if (input.status === 200) {
    return {
      flags: "a",
      skipBytes: input.startByte,
      restart: false,
      rangeIgnored: true,
    };
  }

  // Partial content: align to the server's actual Content-Range start.
  if (input.partialStart !== null) {
    if (input.partialStart > input.startByte) {
      // Server started ahead of our data; appending would leave a gap.
      return { flags: "w", skipBytes: 0, restart: true, rangeIgnored: false };
    }
    if (input.partialStart < input.startByte) {
      // Server resent bytes we already hold; discard the overlap.
      return {
        flags: "a",
        skipBytes: input.startByte - input.partialStart,
        restart: false,
        rangeIgnored: false,
      };
    }
  }

  return { flags: "a", skipBytes: 0, restart: false, rangeIgnored: false };
}

export function applySkip(
  remainingToSkip: number,
  chunkLength: number
): { newRemainingToSkip: number; writeOffset: number; shouldWrite: boolean } {
  if (remainingToSkip <= 0) {
    return { newRemainingToSkip: 0, writeOffset: 0, shouldWrite: true };
  }
  if (chunkLength <= remainingToSkip) {
    return {
      newRemainingToSkip: remainingToSkip - chunkLength,
      writeOffset: 0,
      shouldWrite: false,
    };
  }
  return {
    newRemainingToSkip: 0,
    writeOffset: remainingToSkip,
    shouldWrite: true,
  };
}

export function shouldResetRetryBudget(
  newBytesThisAttempt: number,
  budgetResets: number,
  thresholdBytes: number,
  maxResets: number
): boolean {
  return newBytesThisAttempt >= thresholdBytes && budgetResets < maxResets;
}

export function stallDetected(
  pendingReadSince: number | null,
  now: number,
  timeoutMs: number
): boolean {
  if (pendingReadSince === null) return false;
  return now - pendingReadSince > timeoutMs;
}

export function clampProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(progress, 1));
}
