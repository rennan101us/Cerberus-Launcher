import type { Game, GameShop } from "@types";

export type ReviewSortOption =
  | "newest"
  | "oldest"
  | "score_high"
  | "score_low"
  | "most_voted";

export interface GameReviewsProps {
  shop: GameShop;
  objectId: string;
  game: Game | null;
  userDetailsId?: string;
  hasUserReviewed: boolean;
  isCheckingUserReview: boolean;
  onUserReviewedChange: (hasReviewed: boolean) => void;
  recompilationSlug?: string;
}

export const MAX_REVIEW_CHARS = 1000;
