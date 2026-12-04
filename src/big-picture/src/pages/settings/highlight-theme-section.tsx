import { useCallback } from "react";
import type { LauncherHighlightThemeId } from "@types";
import {
  applyHighlightTheme,
  HIGHLIGHT_THEME_OPTIONS,
  type HighlightThemeOption,
} from "@renderer/helpers/highlight-theme";
import { FocusItem, GridFocusGroup, Typography } from "../../components";
import { useBigPictureToast, useUserPreferences } from "../../hooks";
import { SettingsSection } from "./settings-section";
import "./highlight-theme-section.scss";

const BIG_PICTURE_HIGHLIGHT_THEME_OPTIONS: HighlightThemeOption[] =
  HIGHLIGHT_THEME_OPTIONS.filter((opt) => opt.id !== "neonBlack").map((opt) => {
    if (opt.id === "cerberus") {
      return {
        ...opt,
        primary: "#6E7280",
        secondary: "#9EA2B0",
      };
    }
    if (opt.id === "deepCobalt") {
      return {
        ...opt,
        primary: "#1E40AF",
        secondary: "#2563EB",
      };
    }
    return opt;
  });

function hexToRgbTuple(hex: string): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return "110, 114, 128";
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return "110, 114, 128";
  return `${r}, ${g}, ${b}`;
}

export function applyBigPictureHighlightAccent(
  themeId: LauncherHighlightThemeId,
  customHex?: string
) {
  const normalizedThemeId: LauncherHighlightThemeId =
    themeId === "neonBlack" ? "cerberus" : themeId;
  applyHighlightTheme(normalizedThemeId, customHex);
  const opt = BIG_PICTURE_HIGHLIGHT_THEME_OPTIONS.find(
    (o) => o.id === normalizedThemeId
  );
  const hex =
    normalizedThemeId === "custom"
      ? customHex || "#6F31FF"
      : opt?.primary || "#6E7280";
  const secondaryHex =
    normalizedThemeId === "custom"
      ? customHex || "#8B5CF6"
      : opt?.secondary || hex;
  const rgb = hexToRgbTuple(hex);
  const root = document.documentElement.style;
  root.setProperty("--bp-highlight", hex);
  root.setProperty("--bp-highlight-secondary", secondaryHex);
  root.setProperty("--bp-highlight-rgb", rgb);
  if (typeof window !== "undefined" && window.electron?.musicUpdateSettings) {
    void window.electron.musicUpdateSettings({ highlightColor: hex }).catch(() => {});
  }
  root.setProperty("--tertiary", hex);
  root.setProperty("--tertiary-hover", `rgba(${rgb}, 0.5)`);
  root.setProperty("--tertiary-border", `rgba(${rgb}, 0.25)`);
  root.setProperty("--color-primary", hex);
  root.setProperty("--color-accent", hex);
  root.setProperty("--color-accent-secondary", secondaryHex);
  root.setProperty("--color-accent-rgb", rgb);
}

export function HighlightThemeSection() {
  const userPreferences = useUserPreferences();
  const { showSuccessToast } = useBigPictureToast();

  const rawHighlight: LauncherHighlightThemeId =
    userPreferences?.highlightTheme ?? "cerberus";
  const activeHighlight: LauncherHighlightThemeId =
    rawHighlight === "neonBlack" ? "cerberus" : rawHighlight;
  const customHighlightColor =
    userPreferences?.customHighlightColor ?? "#6F31FF";

  const handleSelectHighlight = useCallback(
    async (themeId: LauncherHighlightThemeId, customHex?: string) => {
      const resolvedHex = customHex ?? customHighlightColor;
      applyBigPictureHighlightAccent(themeId, resolvedHex);
      globalThis.window.dispatchEvent(
        new CustomEvent("cerberus:highlight-theme-updated")
      );
      try {
        await window.electron.updateUserPreferences({
          highlightTheme: themeId,
          ...(customHex ? { customHighlightColor: customHex } : {}),
        });
        showSuccessToast("Cor de destaque atualizada");
      } catch {
        // ignore
      }
    },
    [customHighlightColor, showSuccessToast]
  );

  return (
    <SettingsSection
      title="Cor de Destaque (Highlight)"
      description="Personalize a cor principal de destaque dos botões, barras de progresso e indicadores no modo Big Picture."
    >
      <GridFocusGroup
        regionId="settings-general-highlight-grid"
        className="bp-highlight-theme__grid"
      >
        {BIG_PICTURE_HIGHLIGHT_THEME_OPTIONS.map((opt) => {
          const isActive = activeHighlight === opt.id;
          const focusId = `settings-highlight-${opt.id}`;
          return (
            <FocusItem
              key={opt.id}
              id={focusId}
              actions={{
                primary: () => void handleSelectHighlight(opt.id),
              }}
              asChild
            >
              <button
                type="button"
                className={`bp-highlight-theme__card ${
                  isActive ? "bp-highlight-theme__card--active" : ""
                }`}
                onClick={() => void handleSelectHighlight(opt.id)}
              >
                <span
                  className="bp-highlight-theme__swatch"
                  style={{
                    background: `linear-gradient(135deg, ${opt.primary}, ${opt.secondary})`,
                  }}
                />
                <span className="bp-highlight-theme__meta">
                  <span className="bp-highlight-theme__name">{opt.name}</span>
                  <span className="bp-highlight-theme__subtitle">
                    {opt.subtitle}
                  </span>
                </span>
              </button>
            </FocusItem>
          );
        })}
        <FocusItem
          id="settings-highlight-custom-color"
          actions={{
            primary: () => {
              const input = document.getElementById(
                "bp-highlight-custom-color-input"
              ) as HTMLInputElement | null;
              if (input) {
                input.focus();
                input.click();
              }
            },
          }}
          asChild
        >
          <button
            type="button"
            className={`bp-highlight-theme__card ${
              activeHighlight === "custom" ? "bp-highlight-theme__card--active" : ""
            }`}
            onClick={() => {
              const input = document.getElementById(
                "bp-highlight-custom-color-input"
              ) as HTMLInputElement | null;
              input?.click();
            }}
          >
            <span
              className="bp-highlight-theme__swatch"
              style={{ background: customHighlightColor }}
            />
            <span className="bp-highlight-theme__meta">
              <span className="bp-highlight-theme__name">Cor Personalizada</span>
              <span className="bp-highlight-theme__subtitle">
                {customHighlightColor.toUpperCase()}
              </span>
            </span>
          </button>
        </FocusItem>
      </GridFocusGroup>

      <div className="bp-highlight-theme__custom-row">
        <input
          id="bp-highlight-custom-color-input"
          type="color"
          className="bp-highlight-theme__color-input"
          value={customHighlightColor}
          onChange={(e) => void handleSelectHighlight("custom", e.target.value)}
          aria-label="Cor personalizada de destaque"
        />
        <Typography color="secondary">
          Cor personalizada ({customHighlightColor.toUpperCase()})
        </Typography>
      </div>
    </SettingsSection>
  );
}
