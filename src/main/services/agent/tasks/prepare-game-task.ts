import type { PrepareGameTaskView } from "@types";

export interface PrepareGameTask extends PrepareGameTaskView {
  version: 1;
  updatedAt: number;
  gameKey?: string;
  objectId?: string;
  sourceId?: string;
  approvedAt?: number;
  downloadTimestamp?: number;
  previousTaskId?: string;
}

export const isActivePreparation = (task: PrepareGameTask) =>
  ["enqueueing", "downloading", "waiting_for_game_exit", "preparing", "verifying"].includes(task.state);

export function preparationView(task: PrepareGameTask): PrepareGameTaskView {
  const { id, title, state, revision, choices, sources, approvalId, reason, ownsDownload } = task;
  return { id, title, state, revision, choices, sources, approvalId, reason, ownsDownload };
}
