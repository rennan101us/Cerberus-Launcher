import { CompanionSessionStore } from "../companion-session-store.js";

export type ReactiveTaskEventType =
  | "download_completed"
  | "download_failed"
  | "install_completed"
  | "port_completed"
  | "port_failed";

export interface ReactiveTaskEvent {
  type: ReactiveTaskEventType;
  gameTitle: string;
  detail?: string;
  autoInstall?: boolean;
}

type WakeupHandler = (event: ReactiveTaskEvent) => Promise<void>;

/**
 * Wakeup Reativo para Tarefas Longas:
 * quando um download, instalação ou port termina/falha em background,
 * acorda a Cerberus para encadear o próximo passo e avisar no balão da Soundwave.
 */
export class ReactiveTaskWakeup {
  private static customHandler: WakeupHandler | null = null;

  public static setHandlerForTests(handler?: WakeupHandler | null): void {
    this.customHandler = handler ?? null;
  }

  public static async notifyTaskEvent(event: ReactiveTaskEvent): Promise<void> {
    if (this.customHandler) {
      await this.customHandler(event);
      return;
    }

    const titleMap: Record<ReactiveTaskEventType, string> = {
      download_completed: `Download concluído: ${event.gameTitle}`,
      download_failed: `Falha no download: ${event.gameTitle}`,
      install_completed: `Instalado e pronto: ${event.gameTitle}`,
      port_completed: `Porte concluído: ${event.gameTitle}`,
      port_failed: `Falha no porte: ${event.gameTitle}`,
    };

    const variant =
      event.type === "download_failed" || event.type === "port_failed"
        ? "error"
        : "success";

    const description =
      event.detail ||
      (event.type === "download_completed" && event.autoInstall
        ? "Iniciando preparação e instalação automática agora."
        : "Concluído pela Cerberus em segundo plano.");

    await CompanionSessionStore.appendAssistantMessage(
      {
        id: `wakeup-${Date.now()}`,
        role: "assistant",
        content: `${titleMap[event.type]}. ${description}`,
        timestamp: Date.now(),
      },
      "soundwave"
    );

    try {
      const { SoundwaveWindowService } = await import(
        "../voice/soundwave-window-service.js"
      );
      SoundwaveWindowService.updateState({
        mode: "idle",
        announcement: {
          id: `wakeup-${Date.now()}`,
          title: titleMap[event.type],
          description,
          variant,
          priority: 6,
          kind: "download",
          durationMs: 6000,
        },
      });
    } catch {}
  }
}
