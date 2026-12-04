import { useState } from "react";
import {
  applyChromeOpacityPct,
  getStoredChromeOpacityPct,
} from "../../helpers/chrome-opacity";
import { Typography } from "../../components/common";
import { MusicSlider } from "../music/music-slider";

export function ChromeOpacitySection() {
  const [opacityPct, setOpacityPct] = useState<number>(() =>
    getStoredChromeOpacityPct()
  );

  const handleChange = (next: number) => {
    setOpacityPct(applyChromeOpacityPct(next));
  };

  return (
    <section
      className="settings-section"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        padding: "16px 20px",
        borderRadius: "14px",
        background: "rgba(255, 255, 255, 0.04)",
        border: "1px solid rgba(255, 255, 255, 0.08)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div>
          <Typography variant="h5">Transparência do Cabeçalho e Rodapé</Typography>
          <Typography color="secondary">
            Ajuste a opacidade do cabeçalho superior e do rodapé da plataforma (0% = totalmente transparente)
          </Typography>
        </div>
        <span
          style={{
            fontWeight: 700,
            fontSize: "0.95rem",
            color: "var(--bp-highlight)",
            minWidth: "46px",
            textAlign: "right",
          }}
        >
          {opacityPct}%
        </span>
      </div>

      <MusicSlider
        focusId="settings-general-chrome-opacity-slider"
        min={0}
        max={100}
        step={2}
        value={opacityPct}
        onChange={handleChange}
        aria-label="Transparência do Cabeçalho e Rodapé"
        style={{
          width: "100%",
          accentColor: "var(--bp-highlight)",
          cursor: "pointer",
        }}
      />
    </section>
  );
}
