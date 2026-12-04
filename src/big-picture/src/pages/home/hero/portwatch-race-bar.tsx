import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LockSimpleIcon } from "@phosphor-icons/react";
import cn from "classnames";
import { FocusItem, HorizontalFocusGroup } from "../../../components";
import { BIG_PICTURE_SIDEBAR_ITEM_IDS } from "../../../layout";
import { getItemFocusTarget } from "../../../helpers";
import type { FocusOverrideTarget } from "../../../services";
import { HOME_HERO_ACTIONS_REGION_ID } from "../navigation";
import {
  computePortWatchRace,
  PORTWATCH_MILESTONES,
  type PortWatchTrackerData,
  type ScoredPortWatchEffort,
} from "./portwatch-scoring";
import "./portwatch-race-bar.scss";

const TRACKER_URL = "https://portwatch-vi.xyz/data/tracker.json";
const MARKER_GAP_PX = 46;

interface PortWatchRaceBarProps {
  upNavigationTarget?: FocusOverrideTarget;
  downNavigationTarget?: FocusOverrideTarget;
}

interface PositionedMarker {
  item: ScoredPortWatchEffort;
  trueX: number;
  avatarX: number;
}

let cachedTrackerData: PortWatchTrackerData | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

export function PortWatchRaceBar({
  upNavigationTarget,
  downNavigationTarget,
}: Readonly<PortWatchRaceBarProps>) {
  const [data, setData] = useState<PortWatchTrackerData | null>(
    cachedTrackerData
  );
  const [trackWidth, setTrackWidth] = useState(0);
  const markersRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const now = Date.now();
    if (cachedTrackerData && now - cachedAt < CACHE_TTL_MS) {
      setData(cachedTrackerData);
      return;
    }

    fetch(`${TRACKER_URL}?ts=${Math.floor(now / 6e4)}`, { cache: "no-cache" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: PortWatchTrackerData | null) => {
        if (cancelled || !json || !Array.isArray(json.efforts)) return;
        cachedTrackerData = json;
        cachedAt = Date.now();
        setData(json);
      })
      .catch(() => {
        // Offline or network error: keep fallback state gracefully
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const el = markersRef.current;
    if (!el) return;

    const update = () => setTrackWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const race = useMemo(
    () => (data ? computePortWatchRace(data) : null),
    [data]
  );

  const positionedMarkers = useMemo<PositionedMarker[]>(() => {
    if (!race || !trackWidth) return [];

    const items = race.topProjects
      .map((item) => ({
        item,
        trueX: (item.score / 100) * trackWidth,
        avatarX: (item.score / 100) * trackWidth,
      }))
      .sort((a, b) => a.trueX - b.trueX);

    items.forEach((it, i) => {
      it.avatarX = i
        ? Math.max(it.trueX, items[i - 1].avatarX + MARKER_GAP_PX)
        : it.trueX;
    });

    const shift =
      items.reduce((sum, it) => sum + (it.trueX - it.avatarX), 0) /
      Math.max(1, items.length);

    items.forEach((it, i) => {
      it.avatarX += shift;
      it.avatarX = Math.max(
        22,
        i ? Math.max(it.avatarX, items[i - 1].avatarX + MARKER_GAP_PX) : it.avatarX
      );
    });

    const overflow = items.length
      ? items[items.length - 1].avatarX - (trackWidth - 22)
      : 0;
    if (overflow > 0) {
      items.forEach((it) => {
        it.avatarX -= overflow;
      });
    }

    return items;
  }, [race, trackWidth]);

  const openProjectInBrowser = useCallback((url: string) => {
    void globalThis.window.electron.browser.openTab(url);
  }, []);

  const overallScore = race?.overallScore ?? 0;
  const furthestIdx = race
    ? PORTWATCH_MILESTONES.findIndex((m) => m.key === race.furthestMilestone.key)
    : 0;

  const markerHeight = 76;
  const avatarBottomY = markerHeight - 40;

  return (
    <div className="portwatch-race">
      <div className="portwatch-race__header">
        <div className="portwatch-race__score">
          <span className="portwatch-race__score-value">
            {overallScore.toFixed(1)}%
          </span>
          {race?.furthestMilestone && (
            <span className="portwatch-race__stage">
              {race.furthestMilestone.label}
            </span>
          )}
        </div>
        <FocusItem
          id="home-portwatch-source-link"
          navigationOverrides={{
            left: getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS.home),
            up: upNavigationTarget ?? { type: "block" },
            down:
              positionedMarkers.length > 0
                ? {
                    type: "region",
                    regionId: HOME_HERO_ACTIONS_REGION_ID,
                    entryDirection: "right",
                  }
                : (downNavigationTarget ?? { type: "block" }),
          }}
          actions={{
            primary: () => openProjectInBrowser("https://portwatch-vi.xyz/#race"),
          }}
          asChild
        >
          <button
            type="button"
            className="portwatch-race__source-link"
            onClick={() => openProjectInBrowser("https://portwatch-vi.xyz/#race")}
          >
            PortWatch VI ↗
          </button>
        </FocusItem>
      </div>

      <HorizontalFocusGroup
        regionId={HOME_HERO_ACTIONS_REGION_ID}
        className="portwatch-race__markers"
      >
        <div ref={markersRef} className="portwatch-race__markers-inner">
          {trackWidth > 0 && positionedMarkers.length > 0 && (
            <svg
              className="portwatch-race__lines"
              width={trackWidth}
              height={markerHeight}
              aria-hidden="true"
            >
              {positionedMarkers.map((pm) => {
                const isLeader = pm.item === race?.leader;
                const isPriv = pm.item.isPrivate;
                const stroke = isLeader
                  ? "#ff2e7e"
                  : isPriv
                    ? "#7a5cff"
                    : "rgba(255, 255, 255, 0.35)";

                return (
                  <g key={pm.item.effort.id}>
                    <path
                      d={`M${pm.avatarX} ${avatarBottomY} C ${pm.avatarX} ${avatarBottomY + 18}, ${pm.trueX} ${markerHeight - 16}, ${pm.trueX} ${markerHeight}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth="1.6"
                      strokeDasharray={isPriv ? "3 3" : undefined}
                    />
                    <circle
                      cx={pm.trueX}
                      cy={markerHeight - 2}
                      r="3"
                      fill={stroke}
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {positionedMarkers.map((pm, index) => {
            const isLeader = pm.item === race?.leader;
            const isPriv = pm.item.isPrivate;
            const effort = pm.item.effort;
            const focusId = `home-portwatch-project-${effort.id}`;

            return (
              <FocusItem
                key={effort.id}
                id={focusId}
                navigationOverrides={{
                  left:
                    index === 0
                      ? getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS.home)
                      : undefined,
                  up: getItemFocusTarget("home-portwatch-source-link"),
                  down: downNavigationTarget ?? { type: "block" },
                }}
                actions={{
                  primary: () => openProjectInBrowser(pm.item.projectUrl),
                }}
                asChild
              >
                <button
                  type="button"
                  className={cn("portwatch-race__marker", {
                    "portwatch-race__marker--leader": isLeader,
                    "portwatch-race__marker--private": isPriv,
                  })}
                  style={{ left: `${pm.avatarX}px` }}
                  onClick={() => openProjectInBrowser(pm.item.projectUrl)}
                  title={`${effort.name} · ${pm.item.score.toFixed(1)}%`}
                >
                  <span className="portwatch-race__marker-label">
                    {effort.name} · {pm.item.score.toFixed(1)}%
                  </span>
                  <span className="portwatch-race__marker-avatar">
                    {pm.item.avatarUrl ? (
                      <img src={pm.item.avatarUrl} alt={effort.name} />
                    ) : (
                      <span className="portwatch-race__marker-initials">
                        {effort.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    {isPriv && (
                      <span
                        className="portwatch-race__marker-lock"
                        aria-label="Private build"
                      >
                        <LockSimpleIcon size={10} weight="fill" />
                      </span>
                    )}
                  </span>
                </button>
              </FocusItem>
            );
          })}
        </div>
      </HorizontalFocusGroup>

      <div className="portwatch-race__bar">
        <div
          className="portwatch-race__bar-fill"
          style={{ width: `${Math.min(100, Math.max(0, overallScore))}%` }}
        />
        <div className="portwatch-race__ticks" aria-hidden="true">
          {PORTWATCH_MILESTONES.slice(1, -1).map((m) => (
            <i key={m.key} style={{ left: `${m.at}%` }} />
          ))}
        </div>
      </div>

      <div className="portwatch-race__milestones">
        {PORTWATCH_MILESTONES.map((m, idx) => (
          <div
            key={m.key}
            className={cn("portwatch-race__milestone", {
              "portwatch-race__milestone--reached": idx <= furthestIdx,
              "portwatch-race__milestone--next": idx === furthestIdx + 1,
            })}
            style={{ left: `${m.at}%` }}
          >
            <strong>{m.at}%</strong>
            <span>{m.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
