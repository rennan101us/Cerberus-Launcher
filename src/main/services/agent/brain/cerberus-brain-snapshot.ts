import fs from "node:fs/promises";
import path from "node:path";
import { CerberusBrainSnapshotServiceLayer1 } from "./cerberus-brain-snapshot-parts/cerberus-brain-snapshot-layer-1";
export * from "./cerberus-brain-snapshot-parts/cerberus-brain-snapshot-shared";

export class CerberusBrainSnapshotService extends CerberusBrainSnapshotServiceLayer1 {
  public static async syncAllSnapshots(force = false): Promise<void> {
    if (!force && Date.now() - this.lastSyncTimestamp < 15_000) {
      return;
    }
    if (this.syncInFlight) return this.syncInFlight;

    this.syncInFlight = (async () => {
      try {
        const liveDir = await this.getLiveDir();
        const {
          gamesSublevel,
          downloadsSublevel,
          downloadSourcesSublevel,
          controllerProfilesSublevel,
        } = await this.getProviders();

        const gamesEntries = gamesSublevel
          ? ((await gamesSublevel.iterator().all().catch(() => [])) as Array<[string, any]>)
          : [];
        const downloadsEntries = downloadsSublevel
          ? ((await downloadsSublevel.iterator().all().catch(() => [])) as Array<[string, any]>)
          : [];
        const sourcesEntries = downloadSourcesSublevel
          ? ((await downloadSourcesSublevel.iterator().all().catch(() => [])) as Array<[string, any]>)
          : [];
        const controllerEntries = controllerProfilesSublevel
          ? ((await controllerProfilesSublevel.iterator().all().catch(() => [])) as Array<[string, any]>)
          : [];

        const activeGames = gamesEntries
          .map(([key, g]) => ({ key, ...g }))
          .filter((g) => !g.isDeleted && g.title);

        const favorites = activeGames.filter((g) => Boolean(g.favorite));
        const pinned = activeGames.filter((g) => Boolean(g.isPinned));
        const installed = activeGames.filter((g) => Boolean(g.executablePath));
        const totalPlaytimeMs = activeGames.reduce(
          (acc, g) => acc + (Number(g.playTimeInMilliseconds) || 0),
          0
        );
        const totalHours = (totalPlaytimeMs / 3_600_000).toFixed(1);

        const sortedByPlaytime = [...activeGames]
          .filter((g) => (Number(g.playTimeInMilliseconds) || 0) > 0)
          .sort((a, b) => (b.playTimeInMilliseconds || 0) - (a.playTimeInMilliseconds || 0));

        // 1. 01_Library_Favorites_Playtime.md
        const favLines =
          favorites.length > 0
            ? favorites.map((g) => `- ⭐ **${g.title}** (${this.formatHours(g.playTimeInMilliseconds)} jogadas, ${g.executablePath ? "Instalado" : "Na Biblioteca"})`).join("\n")
            : "- Nenhum jogo marcado como favorito no momento.";

        const pinLines =
          pinned.length > 0
            ? pinned.map((g) => `- 📌 **${g.title}**`).join("\n")
            : "- Nenhum jogo fixado na barra lateral.";

        const playtimeLines =
          sortedByPlaytime.length > 0
            ? sortedByPlaytime
                .slice(0, 15)
                .map(
                  (g, i) =>
                    `${i + 1}. **${g.title}** — **${this.formatHours(g.playTimeInMilliseconds)}**` +
                    (g.lastTimePlayed ? ` (Última sessão: ${new Date(g.lastTimePlayed).toISOString().split("T")[0]})` : "")
                )
                .join("\n")
            : "- Ainda não há horas de jogo registradas.";

        const installedLines =
          installed.length > 0
            ? installed.map((g) => `- **${g.title}** [${g.shop || "local"}] -> \`${g.executablePath}\``).join("\n")
            : "- Nenhum jogo com executável local vinculado no momento.";

        const libraryMd = [
          `# Biblioteca Cerberus: Favoritos, Horas de Jogo & Instalados`,
          `Atualizado em: ${new Date().toISOString()}`,
          ``,
          `## 📊 Estatísticas Gerais do Jogador`,
          `- **Total de Jogos na Biblioteca**: ${activeGames.length}`,
          `- **Jogos Instalados e Prontos**: ${installed.length}`,
          `- **Jogos Favoritados (⭐)**: ${favorites.length}`,
          `- **Tempo Total de Jogo Acumulado**: **${totalHours} horas**`,
          ``,
          `## ⭐ Jogos Favoritados pelo Usuário`,
          favLines,
          ``,
          `## 📌 Jogos Fixados (Pinned)`,
          pinLines,
          ``,
          `## ⏱️ Ranking de Horas de Jogo (Top Mais Jogados)`,
          playtimeLines,
          ``,
          `## 💻 Jogos Instalados no Disco`,
          installedLines,
        ].join("\n");

        await fs.writeFile(path.join(liveDir, "01_Library_Favorites_Playtime.md"), libraryMd, "utf8");

        // 2. 04_Downloads_and_Installers.md
        const gamesMap = new Map(gamesEntries);
        const activeDownloads: string[] = [];
        const completedInstallers: string[] = [];

        for (const [key, dl] of downloadsEntries) {
          const gameObj = gamesMap.get(key);
          const title = gameObj?.title || dl.folderName || key;
          const pct = Math.round((Number(dl.progress) || 0) * 100);
          if (dl.status === "active" || dl.status === "paused" || dl.queued) {
            activeDownloads.push(
              `- **${title}** (${dl.status === "active" ? "Baixando" : "Pausado"} — **${pct}%** concluído) em \`${dl.downloadPath || "Pasta padrão"}\``
            );
          }
          if (pct >= 100 || dl.status === "complete" || dl.folderName) {
            const targetFolder = dl.folderName && dl.downloadPath ? path.join(dl.downloadPath, dl.folderName) : dl.downloadPath;
            completedInstallers.push(
              `- **${title}** [Key: \`${key}\`] — Baixado em \`${targetFolder || "Cerberus Downloads"}\` (${gameObj?.executablePath ? "Já Instalado" : "Pronto para Instalar / Executar Setup"})`
            );
          }
        }

        const downloadsMd = [
          `# Tela de Downloads & Instaladores Prontos`,
          `Atualizado em: ${new Date().toISOString()}`,
          ``,
          `## ⬇️ Downloads Ativos e na Fila (${activeDownloads.length})`,
          activeDownloads.length > 0 ? activeDownloads.join("\n") : "- Nenhum download em andamento no momento.",
          ``,
          `## 📦 Jogos Baixados e Prontos para Instalar (${completedInstallers.length})`,
          completedInstallers.length > 0
            ? completedInstallers.join("\n")
            : "- Nenhum pacote aguardando instalação.",
        ].join("\n");

        await fs.writeFile(path.join(liveDir, "04_Downloads_and_Installers.md"), downloadsMd, "utf8");

        // 3. 03_Catalogue_Tabs_WineTools.md
        const crossOverTools = await this.getCrossOverToolsSummary();
        const sourcesList =
          sourcesEntries.length > 0
            ? sourcesEntries
                .map(([, s]) => `- **${s.name || s.url || "Fonte"}** (${s.status || "Ativa"}, ${s.downloadCount ?? 0} opções)`)
                .join("\n")
            : "- Fontes padrão:Catálogo Steam/Cerberus, Skidrow & Reloaded, DODI Repacks, FitGirl, GOG, Online-Fix e NX Cloud (Switch 1/2).";

        const catalogueMd = [
          `# Catálogo Cerberus (5 Abas) & Fontes de Download`,
          `Atualizado em: ${new Date().toISOString()}`,
          ``,
          `## 🗂️ Abas Disponíveis no Catálogo (/catalogue)`,
          `1. **Windows (\`games\`)**: Jogos PC modernos e clássicos com filtros por gênero, ano, desenvolvedora e fontes de repack.`,
          `2. **macOS Nativo (\`mac-native\`)**: Jogos compilados nativamente para Apple Silicon (M1/M2/M3/M4) com Metal API.`,
          `3. **Nintendo Switch 1 (\`switch1\`)**: Catálogo Switch 1 (NSP/XCI) com download via NX Cloud e porte para macOS .app, iOS e Android.`,
          `4. **Nintendo Switch 2 (\`switch2\`)**: Catálogo e perfis de nova geração Switch 2 com resolução 4K Metal e ASTC GPU.`,
          `5. **Ferramentas Wine (\`crossover-tools\`)**: Launchers e runtimes Windows para garrafas CrossOver/BloodWine.`,
          ``,
          `## 🍷 Status das Ferramentas Wine / CrossOver (Aba 5)`,
          crossOverTools,
          ``,
          `## 🌐 Fontes de Download Cadastradas pelo Usuário`,
          sourcesList,
        ].join("\n");

        await fs.writeFile(path.join(liveDir, "03_Catalogue_Tabs_WineTools.md"), catalogueMd, "utf8");

        // 4. 02_Home_Highlights_Feeds.md
        const homeMd = await this.buildHomeFeedsSnapshot();
        await fs.writeFile(path.join(liveDir, "02_Home_Highlights_Feeds.md"), homeMd, "utf8");

        // 5. 05_System_Saves_Controllers.md
        const ctrlLines =
          controllerEntries.length > 0
            ? controllerEntries.map(([k, c]) => `- Perfil **${c?.name || k}** (${c?.deviceType || "Gamepad"})`).join("\n")
            : "- Perfis padrão habilitados: Xbox Wireless, Nintendo Switch Pro Controller, DualSense e Teclado/Mouse.";

        const systemMd = [
          `# Sistema, Controles, Saves iCloud & Compatibilidade`,
          `- **Plataforma**: ${process.platform === "darwin" ? "macOS Apple Silicon (ARM64)" : process.platform}`,
          `- **Backends Gráficos Suportados**: D3DMetal (GPTK), DXMT, DXVK, Metal Nativo e NXNative (Switch 1 & 2).`,
          `- **Saves na Nuvem**: Sincronização bidirecional iCloud Drive + Ludusavi habilitada.`,
          `## 🎮 Perfis de Controle`,
          ctrlLines,
        ].join("\n");

        await fs.writeFile(path.join(liveDir, "05_System_Saves_Controllers.md"), systemMd, "utf8");

        // 6. 00_Live_Overview.md
        const overviewMd = [
          `# Resumo em Tempo Real do Cerberus.app`,
          `- **Jogos na Biblioteca**: ${activeGames.length} (${installed.length} instalados, ${favorites.length} favoritados ⭐)`,
          `- **Horas Totais Jogadas**: ${totalHours}h` +
            (sortedByPlaytime[0] ? ` (Jogo mais jogado: **${sortedByPlaytime[0].title}** com ${this.formatHours(sortedByPlaytime[0].playTimeInMilliseconds)})` : ""),
          `- **Favoritos**: ${favorites.slice(0, 8).map((f) => f.title).join(", ") || "Nenhum favoritado ainda"}`,
          `- **Downloads em Andamento**: ${activeDownloads.length} | **Prontos para Instalar**: ${completedInstallers.length}`,
          `- **Fontes de Download Ativas**: ${sourcesEntries.length || "Padrão (FitGirl, DODI, Skidrow, GOG, Steam, NX Cloud)"}`,
        ].join("\n");

        await fs.writeFile(path.join(liveDir, "00_Live_Overview.md"), overviewMd, "utf8");

        this.lastSyncTimestamp = Date.now();
      } catch {
        // Silencia erros de I/O em ambiente de teste ou shutdown
      } finally {
        this.syncInFlight = null;
      }
    })();

    return this.syncInFlight;
  }
}
