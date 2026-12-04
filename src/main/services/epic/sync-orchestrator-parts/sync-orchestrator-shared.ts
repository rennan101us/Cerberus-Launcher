import type { EpicConnectedConnection, EpicSnapshotGame, EpicSyncFinished, EpicSyncRun, EpicSyncState, EpicSyncTrigger } from "../../../../types/epic-integration.types";
import type { EpicAuthContext } from "../integration-core";
import { type EpicSnapshotChunk } from "../sync-snapshot.js";

export interface EpicSyncContext {
  auth: EpicAuthContext;
  connection: EpicConnectedConnection;
}

export interface EpicSyncJournal {
  syncRunId: string;
  totalChunks: number | null;
  mergePending: boolean;
  requiresReconnect?: boolean;
}

export interface EpicSyncDependencies {
  capture(): Promise<EpicSyncContext>;
  current(context: EpicSyncContext): boolean;
  library(
    context: EpicSyncContext,
    signal: AbortSignal
  ): Promise<EpicSnapshotGame[]>;
  playtime(
    context: EpicSyncContext,
    signal: AbortSignal,
    fresh: boolean
  ): Promise<Map<string, number>>;
  achievements?(
    context: EpicSyncContext,
    games: EpicSnapshotGame[],
    signal: AbortSignal,
    progress: (processed: number, total: number) => void,
    budget: number
  ): Promise<{ games: EpicSnapshotGame[]; requiresReconnect: boolean }>;
  start(
    context: EpicSyncContext,
    trigger: EpicSyncTrigger,
    signal: AbortSignal
  ): Promise<string>;
  run(
    context: EpicSyncContext,
    id: string,
    signal: AbortSignal
  ): Promise<EpicSyncRun>;
  upload(
    context: EpicSyncContext,
    id: string,
    index: number,
    chunk: EpicSnapshotChunk,
    signal: AbortSignal
  ): Promise<void>;
  commit(
    context: EpicSyncContext,
    id: string,
    signal: AbortSignal
  ): Promise<void>;
  cancel(
    context: EpicSyncContext,
    id: string,
    signal: AbortSignal
  ): Promise<void>;
  journal(context: EpicSyncContext): Promise<EpicSyncJournal | null>;
  saveJournal(
    context: EpicSyncContext,
    value: EpicSyncJournal | null
  ): Promise<void>;
  merge(
    context: EpicSyncContext,
    progress: (processed: number, total: number) => void,
    signal: AbortSignal
  ): Promise<boolean>;
  emit(state: EpicSyncState): void;
  finished(result: EpicSyncFinished): void;
}

export interface Operation {
  context: EpicSyncContext;
  controller: AbortController;
  task: Promise<void>;
  trigger: EpicSyncTrigger;
  id: string | null;
}
