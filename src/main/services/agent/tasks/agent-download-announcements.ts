export interface AgentDownloadMilestone {
  percent: number;
  etaMinutes?: number;
}

export function createDownloadMilestones() {
  const attempts = new Map<string, { percent: number; at: number; completed?: boolean }>();

  const remember = (key: string, update: { percent: number; at: number; completed?: boolean }) => {
    attempts.delete(key);
    attempts.set(key, update);
    if (attempts.size > 64) {
      const oldest = attempts.keys().next().value;
      if (oldest) attempts.delete(oldest);
    }
  };

  return {
    progress(key: string, fraction: number, remainingMs: number, now = Date.now()): AgentDownloadMilestone | undefined {
      if (!Number.isFinite(fraction) || fraction < 0.1 || fraction >= 1) return;
      const percent = Math.floor((fraction * 100 + 0.000001) / 10) * 10;
      const previous = attempts.get(key);
      if (previous && (previous.completed || percent <= previous.percent || now - previous.at < 12_000)) return;
      remember(key, { percent, at: now });
      return {
        percent,
        etaMinutes: Number.isFinite(remainingMs) && remainingMs > 0 ? Math.ceil(remainingMs / 60_000) : undefined,
      };
    },
    complete(key: string, now = Date.now()): boolean {
      if (attempts.get(key)?.completed) return false;
      remember(key, { percent: 100, completed: true, at: now });
      return true;
    },
  };
}
