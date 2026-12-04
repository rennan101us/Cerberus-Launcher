import type { ApplyFixResult, Game } from "@types";
import { findCuratedFix } from "./game-fix-catalog.js";
import {
  backupOriginalDll,
  detectGameLocations,
  extractZipArchive,
  injectSpacewarConfigs,
} from "./game-fix-installer.js";
const log = {
  info: (msg: string, ...args: unknown[]) => {
    try {
      console.info(msg, ...args);
    } catch {}
  },
  warn: (msg: string, ...args: unknown[]) => {
    try {
      console.warn(msg, ...args);
    } catch {}
  },
};

export interface FixApplyOptions {
  donorAppId?: number;
  fixId?: string;
  zipPath?: string;
  customAppId?: number;
}

export interface IFixProvider {
  id: string;
  name: string;
  canHandle(options: FixApplyOptions): boolean;
  apply(game: Game, options: FixApplyOptions): Promise<ApplyFixResult>;
}

export class CuratedCatalogFixProvider implements IFixProvider {
  public id = "curated";
  public name = "Catálogo Curado de Fixes Online (Spacewar)";

  public canHandle(options: FixApplyOptions): boolean {
    return !options.zipPath;
  }

  public async apply(game: Game, options: FixApplyOptions): Promise<ApplyFixResult> {
    const locations = detectGameLocations(game);
    if (!locations) {
      throw new Error("Executável do jogo não encontrado ou diretório inacessível.");
    }

    const curated = findCuratedFix(game.objectId, game.title);
    const donorAppId = options.donorAppId ?? curated?.donorAppId ?? 480;

    const backupCreated = await backupOriginalDll(locations.steamApiDllPath);
    const filesInjected = await injectSpacewarConfigs(locations.binaryDir, donorAppId);

    log.info(
      `[CuratedCatalogFixProvider] Fix Spacewar (${donorAppId}) configurado para ${game.title} em ${locations.binaryDir}`
    );

    return {
      success: true,
      message: `Fix Coop Online (Spacewar AppID ${donorAppId}) configurado com sucesso!`,
      backupCreated,
      filesInjected,
      donorAppId,
    };
  }
}

export class CustomZipFixProvider implements IFixProvider {
  public id = "custom_zip";
  public name = "Fix Customizado via Arquivo ZIP / Drag & Drop";

  public canHandle(options: FixApplyOptions): boolean {
    return Boolean(options.zipPath);
  }

  public async apply(game: Game, options: FixApplyOptions): Promise<ApplyFixResult> {
    if (!options.zipPath) {
      throw new Error("Caminho do arquivo ZIP não fornecido.");
    }

    const locations = detectGameLocations(game);
    if (!locations) {
      throw new Error("Executável do jogo não encontrado ou diretório inacessível.");
    }

    const backupCreated = await backupOriginalDll(locations.steamApiDllPath);
    await extractZipArchive(options.zipPath, locations.binaryDir);

    const donorAppId = options.donorAppId ?? options.customAppId ?? 480;
    const filesInjected = await injectSpacewarConfigs(locations.binaryDir, donorAppId);

    log.info(
      `[CustomZipFixProvider] Fix extraído e configurado para ${game.title} a partir de ${options.zipPath}`
    );

    return {
      success: true,
      message: `Fix do arquivo ZIP aplicado com sucesso em ${game.title}!`,
      backupCreated,
      filesInjected,
      donorAppId,
    };
  }
}
