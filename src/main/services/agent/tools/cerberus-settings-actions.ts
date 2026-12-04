import type { LauncherHighlightThemeId, UserPreferences } from "@types";

const ALLOWED_HIGHLIGHT_THEMES: ReadonlySet<LauncherHighlightThemeId> = new Set([
  "cerberus",
  "electricPurple",
  "nintendoRed",
  "neonBlue",
  "emeraldGreen",
  "sunsetOrange",
  "cyberRose",
  "hyruleGold",
  "deepCobalt",
  "neonBlack",
  "custom",
]);

const THEME_ALIASES: Record<string, LauncherHighlightThemeId> = {
  padrao: "cerberus",
  padrão: "cerberus",
  default: "cerberus",
  cerberus: "cerberus",
  verde: "emeraldGreen",
  emerald: "emeraldGreen",
  roxo: "electricPurple",
  purple: "electricPurple",
  "roxo eletrico": "electricPurple",
  "roxo elétrico": "electricPurple",
  vermelho: "nintendoRed",
  red: "nintendoRed",
  nintendo: "nintendoRed",
  azul: "neonBlue",
  blue: "neonBlue",
  laranja: "sunsetOrange",
  orange: "sunsetOrange",
  rosa: "cyberRose",
  pink: "cyberRose",
  dourado: "hyruleGold",
  ouro: "hyruleGold",
  gold: "hyruleGold",
  cobalto: "deepCobalt",
  cobalt: "deepCobalt",
  preto: "neonBlack",
  dark: "neonBlack",
  custom: "custom",
};

export function normalizeHighlightThemeId(
  input: string
): LauncherHighlightThemeId | null {
  const clean = input.trim();
  if (ALLOWED_HIGHLIGHT_THEMES.has(clean as LauncherHighlightThemeId)) {
    return clean as LauncherHighlightThemeId;
  }
  const lower = clean.toLowerCase();
  return THEME_ALIASES[lower] ?? null;
}

export class CerberusSettingsActions {
  public static async getPreferences(): Promise<Partial<UserPreferences>> {
    try {
      const { db, levelKeys } = await import("@main/level");
      const prefs = await db.get<string, UserPreferences | null>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      );
      return prefs || {};
    } catch {
      return {};
    }
  }

  public static async updatePreferencesPatch(
    patch: Partial<UserPreferences>
  ): Promise<{ ok: boolean; updated: Partial<UserPreferences>; message: string }> {
    try {
      const { db, levelKeys } = await import("@main/level");
      const current = await this.getPreferences();
      const updated = { ...current, ...patch } as UserPreferences;
      await db.put(levelKeys.userPreferences, updated, { valueEncoding: "json" });

      if (patch.highlightTheme || patch.customHighlightColor) {
        try {
          const { SoundwaveWindowService } = await import(
            "../voice/soundwave-window-service.js"
          );
          SoundwaveWindowService.syncAccentFromPreferences(updated);
        } catch {}
      }

      try {
        const { WindowManager } = await import("@main/services/window-manager");
        WindowManager.sendToAppWindows("user-preferences-updated", updated);
        WindowManager.sendToChatWindow("user-preferences-updated", updated);
      } catch {}

      return {
        ok: true,
        updated,
        message: "Configurações da plataforma atualizadas com sucesso.",
      };
    } catch (err: any) {
      return {
        ok: false,
        updated: {},
        message: err?.message || "Não foi possível salvar as preferências.",
      };
    }
  }

  public static async setHighlightTheme(
    themeOrAlias: string,
    customHex?: string
  ): Promise<{ ok: boolean; theme?: LauncherHighlightThemeId; message: string }> {
    const isHex = /^#[0-9a-fA-F]{3,6}$/.test(themeOrAlias.trim());
    if (isHex) {
      const res = await this.updatePreferencesPatch({
        highlightTheme: "custom",
        customHighlightColor: themeOrAlias.trim(),
      });
      return {
        ok: res.ok,
        theme: "custom",
        message: res.ok
          ? `Cor personalizada ${themeOrAlias.trim()} aplicada nos ajustes de cor.`
          : res.message,
      };
    }

    const themeId = normalizeHighlightThemeId(themeOrAlias);
    if (!themeId) {
      return {
        ok: false,
        message: `Tema de cor "${themeOrAlias}" não reconhecido. Use um tema válido ou um código hex (#RRGGBB).`,
      };
    }

    const patch: Partial<UserPreferences> = { highlightTheme: themeId };
    if (customHex && /^#[0-9a-fA-F]{3,6}$/.test(customHex.trim())) {
      patch.customHighlightColor = customHex.trim();
    }
    const res = await this.updatePreferencesPatch(patch);
    return {
      ok: res.ok,
      theme: themeId,
      message: res.ok
        ? `Ajuste de cor alterado para "${themeId}" em toda a plataforma.`
        : res.message,
    };
  }

  public static async toggleSetting(
    key: string,
    value?: boolean
  ): Promise<{ ok: boolean; key: string; value: boolean; message: string }> {
    const current = await this.getPreferences();
    const currentVal = Boolean((current as Record<string, unknown>)[key]);
    const nextVal = typeof value === "boolean" ? value : !currentVal;
    const res = await this.updatePreferencesPatch({
      [key]: nextVal,
    } as Partial<UserPreferences>);
    return {
      ok: res.ok,
      key,
      value: nextVal,
      message: res.ok
        ? `Configuração "${key}" ${nextVal ? "ativada" : "desativada"}.`
        : res.message,
    };
  }
}
