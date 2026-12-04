import {
  ChatCircleTextIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@phosphor-icons/react";
import type { GameShop } from "@types";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IS_DESKTOP } from "../../../../constants";
import { getItemFocusTarget } from "../../../../helpers";
import { BIG_PICTURE_SIDEBAR_ITEM_IDS } from "../../../../layout/navigation";
import type { FocusOverrideTarget } from "../../../../services";
import {
  GAME_COMMENTS_ACTION_ROWS_REGION_ID,
  GAME_COMMENTS_REGION_ID,
} from "../navigation";
import { FocusItem, Typography, VerticalFocusGroup } from "../../../common";

const SIDEBAR_RETURN_TARGET = getItemFocusTarget(
  BIG_PICTURE_SIDEBAR_ITEM_IDS.home
);

interface SteamReviewItem {
  id: string;
  authorSteamId: string;
  reviewText: string;
  votedUp: boolean;
  votesUp: number;
  playtimeHours: number;
  createdAt: number;
}

interface SteamReviewsData {
  appId: string;
  reviewScoreDesc: string;
  totalPositive: number;
  totalNegative: number;
  totalReviews: number;
  positivePercent: number;
  reviews: SteamReviewItem[];
}

export interface GameReviewsProps {
  shop: GameShop;
  objectId: string;
  steamAppId?: string | null;
  topNavigationTarget?: FocusOverrideTarget;
  onHasNavigableActionsChange?: (hasNavigableActions: boolean) => void;
}

function resolveSteamAppId(
  shop: GameShop,
  objectId: string,
  explicitSteamAppId?: string | null
): string | null {
  if (explicitSteamAppId && /^\d+$/.test(explicitSteamAppId.trim())) {
    return explicitSteamAppId.trim();
  }
  if (shop === "steam" && /^\d+$/.test(objectId.trim())) {
    return objectId.trim();
  }
  const match = /(?:steam[:_-]?)?(\d{3,10})$/i.exec(objectId.trim());
  return match ? match[1] : null;
}

function formatReviewDate(unixSeconds: number): string {
  if (!unixSeconds) return "";
  try {
    return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function GameReviews({
  shop,
  objectId,
  steamAppId,
  topNavigationTarget,
  onHasNavigableActionsChange,
}: Readonly<GameReviewsProps>) {
  const { t } = useTranslation("big_picture");
  const [data, setData] = useState<SteamReviewsData | null>(null);
  const [loading, setLoading] = useState(false);

  const resolvedAppId = useMemo(
    () => resolveSteamAppId(shop, objectId, steamAppId),
    [shop, objectId, steamAppId]
  );

  useEffect(() => {
    if (!IS_DESKTOP || !resolvedAppId) {
      setData(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const fetchReviews = async () => {
      try {
        let res: SteamReviewsData | null =
          await globalThis.window.electron.getSteamAppReviews(
            resolvedAppId,
            "brazilian"
          );
        if (!res || !res.reviews || res.reviews.length === 0) {
          const enRes: SteamReviewsData | null =
            await globalThis.window.electron.getSteamAppReviews(
              resolvedAppId,
              "english"
            );
          if (enRes && enRes.reviews && enRes.reviews.length > 0) {
            res = enRes;
          }
        }
        if (!cancelled) setData(res);
      } catch {
        if (!cancelled) setData(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchReviews();

    return () => {
      cancelled = true;
    };
  }, [resolvedAppId]);

  const reviews = data?.reviews ?? [];

  useEffect(() => {
    onHasNavigableActionsChange?.(reviews.length > 0);
  }, [onHasNavigableActionsChange, reviews.length]);

  if (!resolvedAppId || (!loading && !data)) {
    return null;
  }

  const scoreTone =
    data && data.positivePercent >= 70
      ? "positive"
      : data && data.positivePercent >= 40
        ? "mixed"
        : "negative";

  return (
    <VerticalFocusGroup
      regionId={GAME_COMMENTS_REGION_ID}
      navigationOverrides={{
        left: SIDEBAR_RETURN_TARGET,
        up: topNavigationTarget,
      }}
      asChild
    >
      <section
        className="game-page__comments"
        aria-label={t("steam_reviews_title", {
          defaultValue: "Análises da Comunidade Steam",
        })}
      >
        <div className="game-page__comments-header">
          <div className="game-page__comments-title-group">
            <ChatCircleTextIcon size={22} />
            <Typography variant="h2">
              {t("steam_reviews_title", {
                defaultValue: "Análises da Comunidade Steam",
              })}
            </Typography>
          </div>

          {data && (
            <div className="game-page__steam-summary">
              <span
                className={`game-page__steam-badge game-page__steam-badge--${scoreTone}`}
              >
                {data.reviewScoreDesc} ({data.positivePercent}%)
              </span>
              <Typography variant="body" color="secondary">
                {data.totalReviews.toLocaleString()} análises ·{" "}
                {data.totalPositive.toLocaleString()} positivas ·{" "}
                {data.totalNegative.toLocaleString()} negativas
              </Typography>
            </div>
          )}
        </div>

        {loading && !data ? (
          <Typography variant="body" color="secondary">
            Carregando análises da Steam...
          </Typography>
        ) : null}

        {reviews.length > 0 ? (
          <VerticalFocusGroup
            regionId={GAME_COMMENTS_ACTION_ROWS_REGION_ID}
            navigationOverrides={{
              left: SIDEBAR_RETURN_TARGET,
              up: topNavigationTarget,
            }}
            asChild
          >
            <div className="game-page__comments-list">
              {reviews.map((review, index) => (
                <FocusItem
                  key={review.id}
                  id={`game-steam-review-${review.id}`}
                  navigationOrder={index}
                  navigationOverrides={{
                    left: SIDEBAR_RETURN_TARGET,
                    up: index === 0 ? topNavigationTarget : undefined,
                  }}
                  asChild
                >
                  <article className="game-page__comment-card">
                    <div className="game-page__comment-card-header">
                      <span
                        className={`game-page__steam-verdict ${
                          review.votedUp
                            ? "game-page__steam-verdict--up"
                            : "game-page__steam-verdict--down"
                        }`}
                      >
                        {review.votedUp ? (
                          <ThumbsUpIcon size={16} weight="fill" />
                        ) : (
                          <ThumbsDownIcon size={16} weight="fill" />
                        )}
                        {review.votedUp ? "Recomendado" : "Não recomendado"}
                      </span>
                      <Typography variant="body" color="secondary">
                        {review.playtimeHours}h jogadas
                      </Typography>
                    </div>

                    <p className="game-page__comment-text">
                      {review.reviewText}
                    </p>

                    <div className="game-page__comment-meta">
                      <Typography variant="body" color="secondary">
                        {formatReviewDate(review.createdAt)}
                      </Typography>
                      {review.votesUp > 0 && (
                        <Typography variant="body" color="secondary">
                          {review.votesUp} acharam útil
                        </Typography>
                      )}
                    </div>
                  </article>
                </FocusItem>
              ))}
            </div>
          </VerticalFocusGroup>
        ) : null}
      </section>
    </VerticalFocusGroup>
  );
}
