import fs from "node:fs/promises";
import path from "node:path";
import { SecondBrainManager } from "../second-brain-manager.js";
import type { SnapshotDataProviders } from "./cerberus-brain-snapshot-shared";

export class CerberusBrainSnapshotServiceLayer1 {
  protected static mockProviders?: SnapshotDataProviders;

  protected static lastSyncTimestamp = 0;

  protected static syncInFlight: Promise<void> | null = null;

  public static setMockProviders(providers?: SnapshotDataProviders): void {
    this.mockProviders = providers;
  }

  public static async getLiveDir(): Promise<string> {
    const brainRoot = await SecondBrainManager.init();
    const liveDir = path.join(brainRoot, "live");
    await fs.mkdir(liveDir, { recursive: true });
    return liveDir;
  }

  protected static async getProviders(): Promise<SnapshotDataProviders> {
    if (this.mockProviders) return this.mockProviders;
    try {
      const level = await import("@main/level").catch(() => null);
      return {
        gamesSublevel: level?.gamesSublevel,
        downloadsSublevel: level?.downloadsSublevel,
        downloadSourcesSublevel: level?.downloadSourcesSublevel,
        controllerProfilesSublevel: level?.controllerProfilesSublevel,
      };
    } catch {
      return {};
    }
  }

  protected static formatHours(ms?: number): string {
    const totalMinutes = Math.round((Number(ms) || 0) / 60_000);
    if (totalMinutes <= 0) return "0h";
    if (totalMinutes < 60) return `${totalMinutes} min`;
    const hours = (totalMinutes / 60).toFixed(1);
    return `${hours}h`;
  }

  protected static async getCrossOverToolsSummary(): Promise<string> {
    try {
      const mod = await import("@main/services/crossover").catch(() => null);
      if (mod?.CrossOverToolsService?.getToolsWithStatus) {
        const tools = await mod.CrossOverToolsService.getToolsWithStatus();
        return tools
          .map(
            (t: any) =>
              `- **${t.name}** [ID: \`${t.id}\`] — ${t.isInstalled ? "✅ Instalado" : "⬇️ Disponível para Baixar/Instalar"}: ${t.description}`
          )
          .join("\n");
      }
    } catch {}
    return `- **Steam (Windows)** [\`steam\`], **Epic Games Launcher** [\`epic\`], **GOG Galaxy** [\`gog\`], **Battle.net** [\`battlenet\`], **EA App** [\`ea\`], **Ubisoft Connect** [\`ubisoft\`]`;
  }

  protected static async buildHomeFeedsSnapshot(): Promise<string> {
    const sections: string[] = [
      `# Destaques da Tela de Início (Home Feeds)`,
      `Atualizado em: ${new Date().toISOString()}`,
    ];

    try {
      const steamMod = await import(
        "@main/services/home-feeds/steam-feed-service"
      ).catch(() => null);
      const epicMod = await import(
        "@main/services/home-feeds/epic-free-games-service"
      ).catch(() => null);
      const dodiMod = await import(
        "@main/services/home-feeds/community-releases-feed-service"
      ).catch(() => null);
      const skidrowMod = await import(
        "@main/services/home-feeds/community-trending-feed-service"
      ).catch(() => null);

      const [
        featured,
        topSellers,
        newReleases,
        comingSoon,
        epicFree,
        dodi,
        skidrowWeekly,
      ] = await Promise.allSettled([
        steamMod?.SteamFeedService?.getFeed("featured") ?? Promise.resolve([]),
        steamMod?.SteamFeedService?.getFeed("top_sellers") ??
          Promise.resolve([]),
        steamMod?.SteamFeedService?.getFeed("new_releases") ??
          Promise.resolve([]),
        steamMod?.SteamFeedService?.getFeed("coming_soon") ??
          Promise.resolve([]),
        epicMod?.EpicFreeGamesService?.getFreeGames() ?? Promise.resolve([]),
        dodiMod?.DodiFeedService?.getLatestRepacks() ?? Promise.resolve([]),
        skidrowMod?.SkidrowFeedService?.getTrending("weekly") ??
          Promise.resolve([]),
      ]);

      const formatList = (res: PromiseSettledResult<any[]>, limit = 8) => {
        if (
          res.status !== "fulfilled" ||
          !Array.isArray(res.value) ||
          res.value.length === 0
        ) {
          return "- Carregando sob demanda na Home.";
        }
        return res.value
          .slice(0, limit)
          .map((item: any) => `- **${item.title || item.name}**`)
          .join("\n");
      };

      sections.push(
        `## 🔥 Em Destaque na Steam (Featured)\n${formatList(featured)}`
      );
      sections.push(
        `## 🎁 Jogos Grátis da Semana na Epic Games\n${formatList(epicFree, 5)}`
      );
      sections.push(
        `## 🏆 Mais Vendidos (Top Sellers)\n${formatList(topSellers)}`
      );
      sections.push(
        `## ✨ Novos Lançamentos (New Releases)\n${formatList(newReleases)}`
      );
      sections.push(`## ⏳ Em Breve (Coming Soon)\n${formatList(comingSoon)}`);
      sections.push(`## 📦 Últimos Repacks DODI\n${formatList(dodi, 6)}`);
      sections.push(
        `## 📈 Em Alta da Semana no Skidrow & Reloaded\n${formatList(skidrowWeekly, 6)}`
      );
    } catch {
      sections.push("- Feeds da Home disponíveis para consulta ao vivo.");
    }

    return sections.join("\n\n");
  }
}
