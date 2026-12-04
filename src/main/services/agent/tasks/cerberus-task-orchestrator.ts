import { randomUUID } from "node:crypto";
import type { CerberusActionCard } from "@types";

export type CerberusTaskStatus =
  | "queued"
  | "searching"
  | "downloading"
  | "installing"
  | "porting"
  | "completed"
  | "failed";

export interface CerberusAutonomousTask {
  id: string;
  title: string;
  gameTitle: string;
  platform: string;
  sourceName: string;
  status: CerberusTaskStatus;
  autoInstall: boolean;
  autoPortTarget?: "macApp" | "ios" | "android";
  steps: Array<{
    label: string;
    status: "pending" | "in_progress" | "done" | "failed";
  }>;
  createdAt: number;
  updatedAt: number;
}

/**
 * Orquestrador de Tarefas Autônomas em Background da Cerberus (inspirado no Task Center do super-agent-party).
 * Gerencia pipelines multi-etapas (Buscar -> Baixar -> Auto-Instalar / Auto-Portar -> Anunciar por Voz).
 */
export class CerberusTaskOrchestrator {
  private static tasks = new Map<string, CerberusAutonomousTask>();

  public static createDownloadAndInstallTask(params: {
    gameTitle: string;
    platform: string;
    sourceName: string;
    autoInstall?: boolean;
    autoPortTarget?: "macApp" | "ios" | "android";
  }): CerberusAutonomousTask {
    const id = `task-${randomUUID().slice(0, 8)}`;
    const autoInstall = params.autoInstall ?? true;
    const isSwitch = params.platform.toLowerCase().includes("switch");

    const task: CerberusAutonomousTask = {
      id,
      title: `${params.gameTitle} (${params.platform} • ${params.sourceName})`,
      gameTitle: params.gameTitle,
      platform: params.platform,
      sourceName: params.sourceName,
      status: "downloading",
      autoInstall,
      autoPortTarget: params.autoPortTarget || (isSwitch ? "macApp" : undefined),
      steps: [
        { label: `Localizar manifesto em ${params.sourceName}`, status: "done" },
        { label: `Baixar pacotes de ${params.gameTitle}`, status: "in_progress" },
        {
          label: isSwitch
            ? `Preparar e portar ${params.gameTitle} no pipeline Nintendo Switch`
            : `Executar instalador automático (${params.platform})`,
          status: "pending",
        },
        { label: "Registrar na Biblioteca Cerberus e avisar por voz", status: "pending" },
      ],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.tasks.set(id, task);
    return task;
  }

  public static markTaskStepCompleted(taskId: string, stepIndex: number): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    if (task.steps[stepIndex]) {
      task.steps[stepIndex].status = "done";
    }
    if (task.steps[stepIndex + 1] && task.steps[stepIndex + 1].status === "pending") {
      task.steps[stepIndex + 1].status = "in_progress";
    }
    task.updatedAt = Date.now();
  }

  public static getActiveTasks(): CerberusAutonomousTask[] {
    return Array.from(this.tasks.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public static formatTasksSummary(): string {
    const list = this.getActiveTasks().slice(0, 5);
    if (list.length === 0) {
      return "Nenhuma tarefa autônoma em execução no momento.";
    }
    return list
      .map((t) => {
        const currentStep = t.steps.find((s) => s.status === "in_progress")?.label || "Concluído";
        return `- **${t.title}** [${t.status.toUpperCase()}]: ${currentStep}`;
      })
      .join("\n");
  }

  public static toActionCard(task: CerberusAutonomousTask): CerberusActionCard {
    const stepsText = task.steps
      .map((s) => `${s.status === "done" ? "[OK]" : s.status === "in_progress" ? "[->]" : "[ ]"} ${s.label}`)
      .join(" | ");

    return {
      type: "game-action",
      title: `Tarefa Autônoma: ${task.title}`,
      data: {
        gameTitle: task.gameTitle,
        status: "Pipeline Ativo",
        actionName: "open_downloads",
        description: stepsText,
      },
    };
  }

  /**
   * Emite um aviso proativo por voz para o jogador (ex: quando uma tarefa em background avança ou conclui).
   */
  public static notifyPlayerByVoice(text: string): void {
    void (async () => {
      try {
        const { WindowManager } = await import("@main/services/window-manager");
        WindowManager.mainWindow?.webContents.send("agent:proactive-speech", {
          id: `task-speech-${Date.now()}`,
          text,
        });
        WindowManager.sendToChatWindow("agent:proactive-speech", {
          id: `task-speech-${Date.now()}`,
          text,
        });
      } catch {}
    })();
  }
}
