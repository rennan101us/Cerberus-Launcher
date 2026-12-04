import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MagnifyingGlassIcon, TrophyIcon } from "@phosphor-icons/react";
import type { StoreAccountsState } from "@types";
import {
  EmptyState,
  FocusItem,
  GridFocusGroup,
  HorizontalFocusGroup,
  Input,
  SegmentedControl,
  Typography,
  UserProfileAvatar,
  VerticalFocusGroup,
} from "../../components";
import { getBigPictureGameAchievementsPath } from "../../helpers";
import {
  buildResilientCoverCandidates,
  markCoverUrlFailed,
} from "../../helpers/resilient-cover-image";
import { useHeaderTitle, useLibrary, useUserAvatar } from "../../hooks";
import "./achievements.scss";

type AchievementsFilter = "all" | "in_progress" | "completed";

export default function BigPictureAchievementsPage() {
  useHeaderTitle("Conquistas");
  const navigate = useNavigate();
  const { library } = useLibrary();
  const { avatarUrl, effectivePlayerName } = useUserAvatar();
  const [search, setSearch] = useState("");
  const [coverAttemptIndex, setCoverAttemptIndex] = useState<
    Record<string, number>
  >({});
  const [filter, setFilter] = useState<AchievementsFilter>("all");
  const [storeAccounts, setStoreAccounts] = useState<StoreAccountsState | null>(
    null
  );

  useEffect(() => {
    window.electron
      ?.storesGetAccounts?.()
      .then((res) => {
        if (res) setStoreAccounts(res);
      })
      .catch(() => {});
  }, []);

  const hasSteamConnected = useMemo(() => {
    if (!storeAccounts) return false;
    const raw = storeAccounts as unknown as Record<string, unknown>;
    return (
      (Array.isArray(raw.steamAccounts) && raw.steamAccounts.length > 0) ||
      Boolean(raw.steam)
    );
  }, [storeAccounts]);

  const hasEpicConnected = useMemo(() => {
    if (!storeAccounts) return false;
    const raw = storeAccounts as unknown as Record<string, unknown>;
    return (
      (Array.isArray(raw.epicAccounts) && raw.epicAccounts.length > 0) ||
      Boolean(raw.epic)
    );
  }, [storeAccounts]);

  const gamesWithAchievements = useMemo(
    () =>
      library.filter((game) => {
        if ((game.achievementCount ?? 0) > 0) return true;
        if (hasSteamConnected && game.shop === "steam") return true;
        if (hasEpicConnected && game.shop === "epic") return true;
        return false;
      }),
    [hasEpicConnected, hasSteamConnected, library]
  );

  const summary = useMemo(() => {
    let totalUnlocked = 0;
    let totalPossible = 0;
    let platinums = 0;
    for (const game of gamesWithAchievements) {
      const unlocked = game.unlockedAchievementCount ?? 0;
      const total = game.achievementCount ?? 0;
      totalUnlocked += unlocked;
      totalPossible += total;
      if (total > 0 && unlocked >= total) platinums += 1;
    }
    const avgPct =
      totalPossible > 0 ? Math.round((totalUnlocked / totalPossible) * 100) : 0;
    return { totalUnlocked, totalPossible, platinums, avgPct };
  }, [gamesWithAchievements]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gamesWithAchievements
      .filter((game) => {
        if (q && !game.title.toLowerCase().includes(q)) return false;
        const unlocked = game.unlockedAchievementCount ?? 0;
        const total = game.achievementCount ?? 0;
        const isComplete = total > 0 && unlocked >= total;
        if (filter === "completed") return isComplete;
        if (filter === "in_progress") return !isComplete;
        return true;
      })
      .sort((a, b) => {
        const pctA =
          (a.achievementCount ?? 0) > 0
            ? (a.unlockedAchievementCount ?? 0) / (a.achievementCount ?? 1)
            : 0;
        const pctB =
          (b.achievementCount ?? 0) > 0
            ? (b.unlockedAchievementCount ?? 0) / (b.achievementCount ?? 1)
            : 0;
        return pctB - pctA;
      });
  }, [gamesWithAchievements, search, filter]);

  return (
    <VerticalFocusGroup regionId="bp-achievements-page" asChild>
      <section className="bp-achievements-page">
        <div className="bp-achievements-page__banner">
          <div className="bp-achievements-page__user">
            <UserProfileAvatar
              image={avatarUrl}
              alt={effectivePlayerName}
              className="bp-achievements-page__avatar"
              fallbackClassName="bp-achievements-page__avatar--fallback"
              width={64}
              height={64}
              iconSize={36}
            />
            <div>
              <Typography variant="h3">{effectivePlayerName}</Typography>
              <Typography color="secondary">
                Resumo Global de Conquistas
              </Typography>
            </div>
          </div>

          <div className="bp-achievements-page__stats">
            <div className="bp-achievements-page__stat">
              <span className="bp-achievements-page__stat-label">
                Desbloqueadas
              </span>
              <span className="bp-achievements-page__stat-value">
                {summary.totalUnlocked} / {summary.totalPossible}
              </span>
            </div>
            <div className="bp-achievements-page__stat">
              <span className="bp-achievements-page__stat-label">
                Platinados (100%)
              </span>
              <span className="bp-achievements-page__stat-value">
                {summary.platinums}
              </span>
            </div>
            <div className="bp-achievements-page__stat">
              <span className="bp-achievements-page__stat-label">
                Conclusão
              </span>
              <span className="bp-achievements-page__stat-value">
                {summary.avgPct}%
              </span>
            </div>
          </div>
        </div>

        <HorizontalFocusGroup
          regionId="bp-achievements-toolbar"
          className="bp-achievements-page__toolbar"
        >
          <div className="bp-achievements-page__search">
            <Input
              focusId="bp-achievements-search"
              placeholder="Buscar jogo..."
              iconLeft={<MagnifyingGlassIcon size={18} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <SegmentedControl<AchievementsFilter>
            focusId="bp-achievements-filter"
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: "all", label: "Todos" },
              { value: "in_progress", label: "Em Progresso" },
              { value: "completed", label: "100% Platinados" },
            ]}
          />
        </HorizontalFocusGroup>

        {filteredGames.length === 0 ? (
          <EmptyState
            icon={<TrophyIcon size={32} weight="fill" />}
            title="Nenhuma conquista encontrada"
            description="Jogue títulos compatíveis com Steam ou Epic Games para desbloquear conquistas."
          />
        ) : (
          <GridFocusGroup
            regionId="bp-achievements-grid"
            className="bp-achievements-page__grid"
          >
            {filteredGames.map((game) => {
              const unlocked = game.unlockedAchievementCount ?? 0;
              const total = game.achievementCount ?? 0;
              const pct = total > 0 ? Math.round((unlocked / total) * 100) : 0;
              const isComplete = total > 0 && unlocked >= total;
              const focusId = `bp-ach-game-${game.shop}-${game.objectId}`;
              const coverCandidates = buildResilientCoverCandidates(
                game,
                "horizontal"
              );
              const currentIdx = coverAttemptIndex[focusId] ?? 0;
              const cover =
                currentIdx < coverCandidates.length
                  ? coverCandidates[currentIdx]
                  : null;

              return (
                <FocusItem
                  key={focusId}
                  id={focusId}
                  actions={{
                    primary: () =>
                      navigate(getBigPictureGameAchievementsPath(game)),
                  }}
                  asChild
                >
                  <button
                    type="button"
                    className="bp-achievements-page__card"
                    onClick={() =>
                      navigate(getBigPictureGameAchievementsPath(game))
                    }
                  >
                    <div className="bp-achievements-page__cover">
                      {cover ? (
                        <img
                          src={cover}
                          alt={game.title}
                          draggable={false}
                          onError={() => {
                            markCoverUrlFailed(cover);
                            setCoverAttemptIndex((prev) => ({
                              ...prev,
                              [focusId]: (prev[focusId] ?? 0) + 1,
                            }));
                          }}
                        />
                      ) : null}
                      {isComplete ? (
                        <span className="bp-achievements-page__platinum-badge">
                          <TrophyIcon size={14} weight="fill" />
                          100%
                        </span>
                      ) : null}
                    </div>
                    <div className="bp-achievements-page__card-body">
                      <Typography variant="h5">{game.title}</Typography>
                      <div className="bp-achievements-page__card-meta">
                        <span>
                          {unlocked} / {total} conquistas
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="bp-achievements-page__progress-track">
                        <div
                          className={`bp-achievements-page__progress-fill ${
                            isComplete
                              ? "bp-achievements-page__progress-fill--complete"
                              : ""
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                </FocusItem>
              );
            })}
          </GridFocusGroup>
        )}
      </section>
    </VerticalFocusGroup>
  );
}
