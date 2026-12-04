import fs from "node:fs/promises";
import path from "node:path";

export class SecondBrainManager {
  private static brainDir: string;
  private static snapshotFileCache = new Map<string, { content: string; loadedAt: number }>();
  private static playerProfileCache: { content: string; loadedAt: number } | null = null;
  private static readonly CACHE_TTL_MS = 25000;

  public static setBrainDirForTests(dir?: string): void {
    this.brainDir = dir || "";
    this.snapshotFileCache.clear();
    this.playerProfileCache = null;
  }

  public static async init(): Promise<string> {
    if (!this.brainDir) {
      try {
        const electron = await import("electron");
        const app = electron.app || (electron.default as any)?.app;
        if (app?.getPath) {
          this.brainDir = path.join(app.getPath("userData"), "brain");
        } else {
          this.brainDir = path.join(process.cwd(), ".cerberus-brain");
        }
      } catch {
        this.brainDir = path.join(process.cwd(), ".cerberus-brain");
      }
    }

    await fs.mkdir(this.brainDir, { recursive: true });
    await fs.mkdir(path.join(this.brainDir, "games"), { recursive: true });
    await fs.mkdir(path.join(this.brainDir, "live"), { recursive: true });

    const mocPath = path.join(this.brainDir, "00_Cerberus_Memory_MOC.md");
    try {
      await fs.access(mocPath);
    } catch {
      const defaultMoc =
        `# Cerberus Memory Map of Content (MOC)\n\n` +
        `Arquivo de memória contínua local e RAG em tempo real da Cerberus AI.\n\n` +
        `- [[player_profile]]: Preferências permanentes e memória de longo prazo do jogador.\n` +
        `- [[games]]: Fichas individuais de jogos, walkthroughs e notas.\n` +
        `- [[live/00_Live_Overview]]: Resumo geral em tempo real do launcher.\n` +
        `- [[live/01_Library_Favorites_Playtime]]: Jogos favoritados, horas jogadas e instalados.\n` +
        `- [[live/02_Home_Highlights_Feeds]]: Destaques da Home, Steam, Epic Grátis, DODI e Skidrow.\n` +
        `- [[live/03_Catalogue_Tabs_WineTools]]: Catálogo 5 abas, Ferramentas Wine e Fontes de Download.\n` +
        `- [[live/04_Downloads_and_Installers]]: Downloads ativos e instaladores prontos.\n` +
        `- [[live/05_System_Saves_Controllers]]: Controles, Saves iCloud e Compatibilidade.\n`;
      await fs.writeFile(mocPath, defaultMoc, "utf8");
    }

    const profilePath = path.join(this.brainDir, "player_profile.md");
    try {
      await fs.access(profilePath);
    } catch {
      const defaultProfile =
        `# Perfil & Memória de Longo Prazo do Jogador\n\n` +
        `- Sistema: macOS Apple Silicon / Windows\n` +
        `- Preferência de Idioma: pt-BR ou en-GB\n` +
        `- Histórico: Jogador da plataforma Cerberus\n`;
      await fs.writeFile(profilePath, defaultProfile, "utf8");
    }

    return this.brainDir;
  }

  /**
   * Extrai automaticamente fatos e preferências permanentes declaradas pelo jogador
   * (estilo Super-Agent-Party Long-Term Memory) e persiste em player_profile.md.
   */
  public static async extractAndSavePlayerFacts(userText: string): Promise<string | null> {
    const trimmed = userText.trim();
    if (trimmed.length < 8) return null;

    const factPatterns: Array<{ label: string; regex: RegExp }> = [
      {
        label: "Preferência de Fonte/Repack",
        regex: /\b(eu\s+prefiro|sempre\s+prefiro|gosto\s+mais\s+d[aeo]|minha\s+fonte\s+favorita\s+[eé])\s+([^.!?\n]{3,70})/i,
      },
      {
        label: "Preferência de Plataforma",
        regex: /\b(prefiro\s+jogar\s+no|prefiro\s+a\s+vers[ãa]o\s+de|sempre\s+baixo\s+para)\s+(windows|mac(?:\s*os)?|switch\s*1|switch\s*2|apple\s+silicon)/i,
      },
      {
        label: "Hardware / Controle do Jogador",
        regex: /\b(eu\s+uso\s+controle|meu\s+controle\s+[eé]|tenho\s+um\s+mac|meu\s+mac\s+[eé]|jogo\s+com\s+controle)\s+([^.!?\n]{2,60})/i,
      },
      {
        label: "Memória Explícita",
        regex: /\b(lembre(?:-se)?\s+que|anote\s+no\s+segundo\s+c[ée]rebro\s+que|guarde\s+na\s+mem[óo]ria\s+que)\s+([^.!?\n]{4,100})/i,
      },
    ];

    for (const pattern of factPatterns) {
      const match = pattern.regex.exec(trimmed);
      if (match) {
        await this.init();
        const profilePath = path.join(this.brainDir, "player_profile.md");
        const factText = `${pattern.label}: ${match[0].trim()}`;
        const dateTag = new Date().toISOString().split("T")[0];
        const line = `\n- [${dateTag}] ${factText}`;

        try {
          const existing = await fs.readFile(profilePath, "utf8").catch(() => "");
          if (!existing.includes(factText)) {
            await fs.appendFile(profilePath, line, "utf8");
            this.playerProfileCache = null;
          }
          return factText;
        } catch {
          return null;
        }
      }
    }

    return null;
  }

  /**
   * Retorna a memória autobiográfica de longo prazo do jogador (com cache em RAM de 25s).
   */
  public static async getPlayerProfileMemory(): Promise<string> {
    if (
      this.playerProfileCache &&
      Date.now() - this.playerProfileCache.loadedAt < this.CACHE_TTL_MS
    ) {
      return this.playerProfileCache.content;
    }

    await this.init();
    const profilePath = path.join(this.brainDir, "player_profile.md");
    try {
      const raw = await fs.readFile(profilePath, "utf8");
      const content = raw.trim().slice(0, 900);
      this.playerProfileCache = { content, loadedAt: Date.now() };
      return content;
    } catch {
      return "";
    }
  }

  /**
   * Seleciona e lê os arquivos .md de RAG em ~/.cerberus/brain/live/ relevantes para a pergunta do usuário.
   * Utiliza cache em RAM de 25s para evitar leituras bloqueantes em disco durante conversas por voz.
   */
  public static async getRelevantLiveSnapshots(userText: string): Promise<string> {
    await this.init();
    const liveDir = path.join(this.brainDir, "live");
    const filesToRead = new Set<string>(["00_Live_Overview.md"]);

    if (
      /\b(favorit[oa]s?|estrelas?|fixad[oa]s?|pinned|horas?|tempo\s+de\s+jogo|playtime|mais\s+jogad[oa]s?|quantas\s+horas|biblioteca|meus\s+jogos|instalad[oa]s?|cole[çc][ãa]o)\b/i.test(
        userText
      )
    ) {
      filesToRead.add("01_Library_Favorites_Playtime.md");
    }

    if (
      /\b(in[íi]cio|home|destaques?|featured|gr[áa]tis|epic|mais\s+vendidos|top\s+sellers|lan[çc]amentos|em\s+breve|coming\s+soon|dodi|skidrow|em\s+alta|trending|novidades\s+da\s+loja)\b/i.test(
        userText
      )
    ) {
      filesToRead.add("02_Home_Highlights_Feeds.md");
    }

    if (
      /\b(cat[áa]logo|abas?|windows|mac\s*os|nativo|switch\s*1|switch\s*2|ferramentas?\s+wine|crossover|dxvk|d3dmetal|fontes?|repacks?|fitgirl|gog|online-fix|onde\s+baixar)\b/i.test(
        userText
      )
    ) {
      filesToRead.add("03_Catalogue_Tabs_WineTools.md");
    }

    if (
      /\b(downloads?|baixando|baixad[oa]s?|fila|progresso|instalador(es)?|instalar|setup\.exe|prontos?\s+para\s+instalar)\b/i.test(
        userText
      )
    ) {
      filesToRead.add("04_Downloads_and_Installers.md");
    }

    if (
      /\b(control(e|es)|gamepad|joystick|icloud|saves?|nuvem|backup|retroarch|emula|big\s+picture|tema)\b/i.test(
        userText
      )
    ) {
      filesToRead.add("05_System_Saves_Controllers.md");
    }

    const chunks: string[] = [];
    const now = Date.now();

    const profileMem = await this.getPlayerProfileMemory();
    if (profileMem) {
      chunks.push(profileMem);
    }

    for (const fileName of filesToRead) {
      const cached = this.snapshotFileCache.get(fileName);
      if (cached && now - cached.loadedAt < this.CACHE_TTL_MS) {
        if (cached.content) chunks.push(cached.content);
        continue;
      }

      try {
        const content = await fs.readFile(path.join(liveDir, fileName), "utf8");
        const trimmed = content.trim().slice(0, 1800);
        this.snapshotFileCache.set(fileName, { content: trimmed, loadedAt: now });
        if (trimmed) {
          chunks.push(trimmed);
        }
      } catch {}
    }

    return chunks.join("\n\n---\n\n");
  }

  public static async getGameContext(gameTitle?: string): Promise<string> {
    if (!gameTitle) return "";
    await this.init();

    const sanitized = gameTitle.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 50);
    const filePath = path.join(this.brainDir, "games", `${sanitized}.md`);

    try {
      const content = await fs.readFile(filePath, "utf8");
      return content.split("\n").slice(0, 30).join("\n").trim();
    } catch {
      return "";
    }
  }

  public static async saveGameNote(gameTitle: string, note: string): Promise<void> {
    if (!gameTitle || !note) return;
    await this.init();

    const sanitized = gameTitle.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 50);
    const filePath = path.join(this.brainDir, "games", `${sanitized}.md`);

    const entry = `\n- [${new Date().toISOString().split("T")[0]}] ${note.trim()}`;
    try {
      await fs.appendFile(filePath, entry, "utf8");
    } catch {
      const header = `# Memória de Jogo: ${gameTitle}\n`;
      await fs.writeFile(filePath, header + entry, "utf8");
    }
  }

  public static async getRecentMocSummary(): Promise<string> {
    await this.init();
    try {
      const mocPath = path.join(this.brainDir, "00_Cerberus_Memory_MOC.md");
      const moc = await fs.readFile(mocPath, "utf8");
      return moc.slice(0, 500);
    } catch {
      return "";
    }
  }
}
