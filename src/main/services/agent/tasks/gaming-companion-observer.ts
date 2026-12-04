import type { CerberusLanguage, CerberusSoundwaveAnnouncement } from "@types";
import { CompanionSessionStore } from "../companion-session-store.js";
import { CompanionStateEngine } from "../brain/companion-state-engine.js";
import { SemanticMemoryStore } from "../brain/semantic-memory-store.js";

export interface AchievementUnlockContext {
  gameTitle: string;
  achievementTitle: string;
  description?: string;
  isRare?: boolean;
  isPlatinum?: boolean;
  iconUrl?: string;
  language?: CerberusLanguage;
}

export function formatCerberusAchievementReaction(
  ctx: AchievementUnlockContext
): { title: string; speech: string } {
  const en = ctx.language === "en-GB";
  if (ctx.isPlatinum) {
    return {
      title: en
        ? `Platinum in ${ctx.gameTitle}: ${ctx.achievementTitle}`
        : `Platina em ${ctx.gameTitle}: ${ctx.achievementTitle}`,
      speech: en
        ? `Splendid. You just completed ${ctx.gameTitle} with "${ctx.achievementTitle}". Even I am mildly impressed.`
        : `Platina conquistada em ${ctx.gameTitle} com "${ctx.achievementTitle}". Até eu preciso admitir, isso foi impecável.`,
    };
  }
  if (ctx.isRare) {
    return {
      title: en
        ? `Rare Achievement: ${ctx.achievementTitle}`
        : `Conquista Rara: ${ctx.achievementTitle}`,
      speech: en
        ? `A rare trophy in ${ctx.gameTitle}: "${ctx.achievementTitle}". Quite an elegant display of stubbornness.`
        : `Conquista rara desbloqueada em ${ctx.gameTitle}: "${ctx.achievementTitle}". Nada mal para um mero mortal.`,
    };
  }
  return {
    title: en
      ? `Achievement Unlocked: ${ctx.achievementTitle}`
      : `Conquista: ${ctx.achievementTitle}`,
    speech: en
      ? `You unlocked "${ctx.achievementTitle}" in ${ctx.gameTitle}. Nicely done.`
      : `Você desbloqueou "${ctx.achievementTitle}" em ${ctx.gameTitle}. Excelente jogada.`,
  };
}

type BubbleEmitter = (announcement: CerberusSoundwaveAnnouncement) => void;

export class GamingCompanionObserver {
  private static customBubbleEmitter: BubbleEmitter | null = null;

  public static setBubbleEmitterForTests(emitter?: BubbleEmitter | null): void {
    this.customBubbleEmitter = emitter ?? null;
  }

  public static onActiveGameChanged(gameTitle: string | null): void {
    CompanionSessionStore.setActiveGameTitle(gameTitle);
  }

  public static async onAchievementUnlocked(
    ctx: AchievementUnlockContext
  ): Promise<CerberusSoundwaveAnnouncement> {
    const reaction = formatCerberusAchievementReaction(ctx);
    const announcement: CerberusSoundwaveAnnouncement = {
      id: `ach-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: reaction.title,
      description: reaction.speech,
      variant: "success",
      durationMs: ctx.isPlatinum ? 8000 : 6200,
      priority: ctx.isPlatinum ? 9 : 8,
      kind: "achievement",
      iconUrl: ctx.iconUrl,
    };

    await CompanionStateEngine.applyTurnUpdate({
      userText: `Desbloqueei a conquista ${ctx.achievementTitle} em ${ctx.gameTitle}`,
      suggestedMood: "impressed",
      affinityDelta: ctx.isPlatinum ? 3 : 1,
    });

    await SemanticMemoryStore.addMemory(
      `Desbloqueou a conquista "${ctx.achievementTitle}" em ${ctx.gameTitle}.`,
      "shared_gaming",
      ctx.isPlatinum ? 5 : ctx.isRare ? 4 : 3
    );

    if (this.customBubbleEmitter) {
      this.customBubbleEmitter(announcement);
      return announcement;
    }

    try {
      const { SoundwaveWindowService } = await import(
        "../voice/soundwave-window-service.js"
      );
      SoundwaveWindowService.updateState({
        mode: "idle",
        mood: "impressed",
        announcement,
      });
    } catch {}

    try {
      const { WindowManager } = await import("@main/services/window-manager");
      WindowManager.sendToAppWindows("agent:proactive-speech", {
        id: announcement.id,
        text: reaction.speech,
      });
    } catch {}

    return announcement;
  }
}
