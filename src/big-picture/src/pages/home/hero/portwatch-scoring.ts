export interface PortWatchGtaProgress {
  loads?: number | boolean | null;
  boots?: number | boolean | null;
  menu?: number | boolean | null;
  world?: number | boolean | null;
  playable?: number | boolean | null;
  story?: number | null;
  render?: number | null;
  fps?: number | null;
  stability?: number | string | null;
}

export interface PortWatchEffort {
  id: string;
  name: string;
  repo?: string | null;
  tier?: string;
  approach?: string;
  nuked?: boolean | { keepScore?: boolean } | null;
  private?: boolean;
  basedOn?: string[];
  avatar?: string | null;
  manualScore?: number | null;
  stats?: { stars?: number } | null;
  gta?: PortWatchGtaProgress;
  groundwork?: Record<string, number>;
}

export interface PortWatchTrackerData {
  updated?: string;
  efforts: PortWatchEffort[];
}

export interface ScoredPortWatchEffort {
  effort: PortWatchEffort;
  score: number;
  reached: string;
  isPrivate: boolean;
  avatarUrl: string | null;
  projectUrl: string;
}

export interface PortWatchMilestone {
  key: string;
  label: string;
  at: number;
}

export const PORTWATCH_MILESTONES: PortWatchMilestone[] = [
  { key: "groundwork", label: "Groundwork", at: 0 },
  { key: "loads", label: "Exe runs", at: 10 },
  { key: "boots", label: "First frame", at: 20 },
  { key: "menu", label: "Main menu", at: 30 },
  { key: "world", label: "In the world", at: 40 },
  { key: "playable", label: "Playable", at: 50 },
  { key: "complete", label: "Complete", at: 100 },
];

const LADDER_KEYS = ["loads", "boots", "menu", "world", "playable"] as const;

const STABILITY_MAP: Record<string, number> = {
  unknown: 0,
  constant: 0,
  often: 0.25,
  sometimes: 0.55,
  rarely: 0.8,
  stable: 1,
};

const GROUNDWORK_WEIGHTS: Array<[string, number]> = [
  ["loader", 0.2],
  ["shaders", 0.28],
  ["graphics", 0.32],
  ["proven", 0.2],
];

const clamp01 = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
};

export function ladderValue(v: unknown): number {
  if (v === true) return 1;
  if (v === false || v == null) return 0;
  return clamp01(v);
}

export function isPrivateBuild(effort: PortWatchEffort): boolean {
  return Boolean(effort.private) || !effort.repo;
}

export function getEffortAvatarUrl(effort: PortWatchEffort): string | null {
  if (effort.avatar) {
    if (/^https?:\/\//i.test(effort.avatar)) {
      return effort.avatar;
    }
    const cleanPath = effort.avatar.replace(/^\/+/, "");
    return `https://portwatch-vi.xyz/${cleanPath}`;
  }
  if (effort.repo && effort.repo.includes("/")) {
    const owner = effort.repo.split("/")[0];
    if (owner) return `https://github.com/${owner}.png?size=64`;
  }
  return null;
}

export function getEffortProjectUrl(effortId: string): string {
  return `https://portwatch-vi.xyz/#effort-${encodeURIComponent(effortId)}`;
}

const TICK_BY_KEY: Record<string, number> = Object.fromEntries(
  PORTWATCH_MILESTONES.map((m) => [m.key, m.at])
);

export function countsInHeadline(effort: PortWatchEffort): boolean {
  if (!effort.nuked) return true;
  return typeof effort.nuked === "object" && effort.nuked.keepScore === true;
}

export function scorePortWatchEffort(effort: PortWatchEffort): {
  score: number;
  reached: string;
} {
  const gta = effort.gta ?? {};
  const gw = GROUNDWORK_WEIGHTS.reduce(
    (sum, [key, weight]) => sum + weight * clamp01(effort.groundwork?.[key]),
    0
  );

  let score = TICK_BY_KEY.loads * gw;
  let reached = "groundwork";
  let prevTick = score;

  for (const key of LADDER_KEYS) {
    const val = ladderValue(gta[key]);
    if (val >= 1) {
      score = TICK_BY_KEY[key];
      prevTick = score;
      reached = key;
      continue;
    }
    if (val > 0) {
      score = Math.max(score, prevTick + val * (TICK_BY_KEY[key] - prevTick));
    }
    break;
  }

  if (reached === "playable") {
    const story = clamp01(gta.story);
    const render = clamp01(gta.render);
    const perf = clamp01((Number(gta.fps) || 0) / 30);
    const stability =
      typeof gta.stability === "number"
        ? clamp01(gta.stability)
        : (STABILITY_MAP[String(gta.stability ?? "unknown")] ?? 0);

    const tracks =
      story * 0.35 + render * 0.25 + perf * 0.2 + stability * 0.2;
    score =
      TICK_BY_KEY.playable +
      tracks * (TICK_BY_KEY.complete - TICK_BY_KEY.playable);
    if (tracks >= 1) reached = "complete";
  }

  if (
    typeof effort.manualScore === "number" &&
    Number.isFinite(effort.manualScore)
  ) {
    score = Math.min(100, Math.max(0, effort.manualScore));
  }

  return {
    score: Math.round(score * 10) / 10,
    reached,
  };
}

export function computePortWatchRace(data: PortWatchTrackerData): {
  overallScore: number;
  furthestMilestone: PortWatchMilestone;
  leader: ScoredPortWatchEffort | null;
  topProjects: ScoredPortWatchEffort[];
} {
  const active = (data.efforts ?? []).filter(countsInHeadline);
  const scored: ScoredPortWatchEffort[] = active
    .map((effort) => {
      const { score, reached } = scorePortWatchEffort(effort);
      return {
        effort,
        score,
        reached,
        isPrivate: isPrivateBuild(effort),
        avatarUrl: getEffortAvatarUrl(effort),
        projectUrl: getEffortProjectUrl(effort.id),
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.effort.stats?.stars ?? 0) - (a.effort.stats?.stars ?? 0)
    );

  const leader = scored[0] ?? null;
  const overallScore = leader ? leader.score : 0;
  const furthestIdx = scored.reduce((best, item) => {
    const idx = PORTWATCH_MILESTONES.findIndex((m) => m.key === item.reached);
    return idx > best ? idx : best;
  }, 0);
  const furthestMilestone =
    PORTWATCH_MILESTONES[furthestIdx] ?? PORTWATCH_MILESTONES[0];

  return {
    overallScore,
    furthestMilestone,
    leader,
    topProjects: scored.slice(0, 6),
  };
}
