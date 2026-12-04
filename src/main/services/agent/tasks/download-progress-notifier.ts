import type { CerberusLanguage } from "@types";

export interface ProgressMilestoneEvent {
  taskId: string;
  gameTitle: string;
  kind: "download" | "install";
  milestonePercent: number; // 20, 40, 60, 80, 100
  chatMessage: string;
  voiceMessage: string;
  shouldSpeak: boolean;
}

interface TrackedTaskState {
  lastMilestone: number;
  lastNotifiedAt: number;
}

const DEFAULT_ANTI_SPAM_MS = 15_000;

/**
 * Controla avisos de progresso de download/instalação a cada 20% (20, 40, 60, 80, 100%),
 * com proteção anti-spam (< 15s entre marcos pula intermediários, mas nunca pula 100%).
 */
export class DownloadProgressMilestoneTracker {
  private readonly tasks = new Map<string, TrackedTaskState>();

  public evaluate(params: {
    taskId: string;
    gameTitle: string;
    kind: "download" | "install";
    percent: number;
    language: CerberusLanguage;
    voiceEnabled: boolean;
    now?: number;
    antiSpamMs?: number;
  }): ProgressMilestoneEvent | null {
    const clamped = Math.max(0, Math.min(100, Math.floor(params.percent)));
    const milestone = Math.floor(clamped / 20) * 20;
    if (milestone < 20) return null;

    const now = params.now ?? Date.now();
    const antiSpamMs = params.antiSpamMs ?? DEFAULT_ANTI_SPAM_MS;
    const prev = this.tasks.get(params.taskId);

    if (prev && milestone <= prev.lastMilestone) {
      return null;
    }

    // Proteção anti-spam: se passou menos de 15s desde o último aviso e ainda não chegou a 100%,
    // pula o marco intermediário para não inundar voz/chat em downloads muito rápidos.
    if (prev && milestone < 100 && now - prev.lastNotifiedAt < antiSpamMs) {
      return null;
    }

    this.tasks.set(params.taskId, {
      lastMilestone: milestone,
      lastNotifiedAt: now,
    });

    if (milestone >= 100) {
      this.tasks.delete(params.taskId);
    }

    const isEn = params.language === "en-GB";
    const actionPt = params.kind === "download" ? "download" : "instalação";
    const actionEn = params.kind === "download" ? "download" : "installation";

    const chatMessage =
      milestone >= 100
        ? isEn
          ? `${params.gameTitle}: ${actionEn} complete (100%). Ready for you.`
          : `${params.gameTitle}: ${actionPt} concluído (100%). Pronto para você.`
        : isEn
          ? `${params.gameTitle}: ${actionEn} reached ${milestone}%.`
          : `${params.gameTitle}: ${actionPt} chegou a ${milestone}%.`;

    return {
      taskId: params.taskId,
      gameTitle: params.gameTitle,
      kind: params.kind,
      milestonePercent: milestone,
      chatMessage,
      voiceMessage: chatMessage,
      shouldSpeak: params.voiceEnabled,
    };
  }

  public clear(taskId: string): void {
    this.tasks.delete(taskId);
  }
}
