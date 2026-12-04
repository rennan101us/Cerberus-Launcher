import type { GameReview, GameReviewAnswer, GameShop } from "@types";
import { MILLISECONDS_IN_HOUR, REVIEW_MIN_PLAYTIME_IN_MS } from "@renderer/constants";

export interface ReviewThreadProps {
  shop: GameShop;
  objectId: string;
  review: GameReview;
  userDetailsId?: string;
  canReply: boolean;
  isVisible: boolean;
  isVoting: boolean;
  previousVotes: { upvotes: number; downvotes: number };
  onVoteReview: (reviewId: string, voteType: "upvote" | "downvote") => void;
  onDeleteReview: (reviewId: string) => void;
  onToggleVisibility: (reviewId: string) => void;
  onAnimationComplete: (
    reviewId: string,
    votes: { upvotes: number; downvotes: number }
  ) => void;
  composerOpen: boolean;
  onComposerOpenChange: (open: boolean) => void;
}

export const REPLY_MIN_PLAYTIME_IN_HOURS =
  REVIEW_MIN_PLAYTIME_IN_MS / MILLISECONDS_IN_HOUR;

export const REPLIES_TAKE = 10;

export const PREVIEW_LIMIT = 5;

export const VOTE_FEEDBACK_MS = 500;

export const electron = globalThis.electron as Electron;

export const voteDelta = (next: boolean, previous: boolean) =>
  Number(next) - Number(previous);

export const getOptimisticReplyVote = (
  reply: GameReviewAnswer,
  voteType: "upvote" | "downvote"
) => {
  let hasUpvoted = reply.hasUpvoted;
  let hasDownvoted = reply.hasDownvoted;

  if (voteType === "upvote") {
    hasUpvoted = !reply.hasUpvoted;
    hasDownvoted = hasUpvoted ? false : reply.hasDownvoted;
  }

  if (voteType === "downvote") {
    hasDownvoted = !reply.hasDownvoted;
    hasUpvoted = hasDownvoted ? false : reply.hasUpvoted;
  }

  return {
    ...reply,
    hasUpvoted,
    hasDownvoted,
    upvotes: Math.max(
      0,
      (reply.upvotes || 0) + voteDelta(hasUpvoted, reply.hasUpvoted)
    ),
    downvotes: Math.max(
      0,
      (reply.downvotes || 0) + voteDelta(hasDownvoted, reply.hasDownvoted)
    ),
  };
};

export const mergeReplies = (
  existing: GameReviewAnswer[],
  incoming: GameReviewAnswer[]
) => {
  const seen = new Set(existing.map((reply) => reply.id));
  const merged = [
    ...existing,
    ...incoming.filter((reply) => !seen.has(reply.id)),
  ];

  return merged.toSorted((a, b) => {
    const difference =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

    return difference !== 0 ? difference : a.id.localeCompare(b.id);
  });
};
