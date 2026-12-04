export interface CheatEntry {
  name: string;
  enabled: boolean;
  codeLines: string[];
}

export interface CheatValidationResult {
  valid: boolean;
  masterEnabled: boolean;
  cheats: CheatEntry[];
  error?: string;
}

export class CheatManagerService {
  /**
   * Parses and validates a Switch cheat file against expected Title ID / Build ID.
   * All imported cheats start disabled by default with masterEnabled = false.
   */
  public static parseAndValidate(params: {
    content: string;
    fileName?: string;
    expectedBuildId?: string;
  }): CheatValidationResult {
    if (params.expectedBuildId && params.fileName) {
      const normalizedFile = params.fileName.toLowerCase();
      const normalizedBuild = params.expectedBuildId.toLowerCase();
      if (!normalizedFile.includes(normalizedBuild)) {
        return {
          valid: false,
          masterEnabled: false,
          cheats: [],
          error: `Build ID incompatível: esperado ${params.expectedBuildId}.`,
        };
      }
    }

    const cheats: CheatEntry[] = [];
    let current: CheatEntry | null = null;

    for (const rawLine of params.content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const header = line.match(/^\[(.+)\]$/);
      if (header) {
        if (current && current.codeLines.length > 0) cheats.push(current);
        current = { name: header[1].trim(), enabled: false, codeLines: [] };
      } else if (current) {
        current.codeLines.push(line);
      }
    }
    if (current && current.codeLines.length > 0) cheats.push(current);

    if (cheats.length === 0) {
      return {
        valid: false,
        masterEnabled: false,
        cheats: [],
        error: "Nenhum bloco de cheat válido encontrado.",
      };
    }

    return {
      valid: true,
      masterEnabled: false,
      cheats,
    };
  }
}
