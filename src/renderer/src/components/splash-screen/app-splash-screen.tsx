import { useEffect, useMemo, useRef, useState } from "react";
import type { AppUpdaterEvent } from "@types";
import cerberusAnimatedLogoUrl from "@renderer/assets/Cerberus_Neutral_Idle_Motion_With_Text.svg?url";
import cerberusStartupJpUrl from "@renderer/assets/audio/cerberus-startup-jp.mp3";
import cn from "classnames";
import { playStartupSplashSoundOnce } from "./startup-splash-audio";
import "./app-splash-screen.scss";

const GOTH_GAMER_QUOTES: readonly string[] = [
  "Carregando Matrix...",
  "Pesquisando na DarkWeb...",
  "Procurando ajuda no Reddit...",
  "Navegando pela Baía Pirata...",
  "Link Starting...",
  "Excluindo arquivos de Furry...",
  "Deletando conta do xvideos...",
  "Assistindo vídeos de gatinho...",
  "Comendo todos os cookies...",
  "Clicando em todos os banners...",
  "Dançando pro TikTok...",
  "Visitando Castelos...",
  "Vagando pelo cemitério de fotos não postadas...",
  "Chorando pela Going Merry...",
  "Hackeando a Microsoft para rodar Minecraft a 120 FPS...",
  "Se sentindo animada e perigosamente instável...",
  "Ignorando 42 notificações do Discord...",
  "Invocando demônios para melhorar o FPS...",
  "Desfragmentando minha sanidade mental...",
  "Procurando onde foi parar meu delineador preto...",
  "Otimizando o Wine com lágrimas de desenvolvedor...",
  "Tomando café gelado no escuro...",
  "Compilando shaders com puro ódio no coração...",
  "Espionando o histórico do seu navegador... brincadeirinha...",
  "Ajeitando meus piercings virtuais...",
  "Roubando a internet do vizinho...",
  "Pensando se viro vampira ou zeradora de RPG...",
  "Formatando memórias ruins...",
  "Ajustando a postura na cadeira gamer... mentira...",
  "Iniciando Cerberus. Comporte-se...",
];

export interface AppSplashScreenProps {
  onDismissed?: () => void;
  minDurationMs?: number;
  compact?: boolean;
}

interface SplashUpdateState {
  phase: "idle" | "downloading" | "installing";
  version: string | null;
  percent: number;
}

export function AppSplashScreen({
  onDismissed,
  minDurationMs = 8000,
  compact = false,
}: Readonly<AppSplashScreenProps>) {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [updateState, setUpdateState] = useState<SplashUpdateState>({
    phase: "idle",
    version: null,
    percent: 0,
  });
  const installTriggeredRef = useRef(false);

  // Pick a random quote on mount, then rotate every 1.4s if it stays open
  const [quoteIndex, setQuoteIndex] = useState(() =>
    Math.floor(Math.random() * GOTH_GAMER_QUOTES.length)
  );

  const currentQuote = useMemo(
    () => GOTH_GAMER_QUOTES[quoteIndex] || GOTH_GAMER_QUOTES[0],
    [quoteIndex]
  );

  useEffect(() => {
    playStartupSplashSoundOnce(cerberusStartupJpUrl);

    const rotateTimer = setInterval(() => {
      setQuoteIndex((prev) => (prev + 1) % GOTH_GAMER_QUOTES.length);
    }, 1400);

    const minTimer = setTimeout(() => {
      setMinTimeElapsed(true);
    }, minDurationMs);

    return () => {
      clearInterval(rotateTimer);
      clearTimeout(minTimer);
    };
  }, [minDurationMs]);

  useEffect(() => {
    const unsubscribe = window.electron?.onAutoUpdaterEvent?.(
      (event: AppUpdaterEvent) => {
        if (event.type === "update-available") {
          setUpdateState({
            phase: "downloading",
            version: event.info?.version ?? null,
            percent: 0,
          });
        } else if (event.type === "download-progress") {
          setUpdateState((prev) => ({
            phase: "downloading",
            version: prev.version,
            percent: Math.max(0, Math.min(100, Math.round(event.percent ?? 0))),
          }));
        } else if (event.type === "update-downloaded") {
          setUpdateState({
            phase: "installing",
            version: event.version ?? null,
            percent: 100,
          });
          if (!installTriggeredRef.current) {
            installTriggeredRef.current = true;
            setTimeout(() => {
              void window.electron?.restartAndInstallUpdate?.();
            }, 600);
          }
        } else if (
          event.type === "error" ||
          event.type === "update-not-available"
        ) {
          setUpdateState((prev) =>
            prev.phase === "installing"
              ? prev
              : { phase: "idle", version: null, percent: 0 }
          );
        }
      }
    );

    return () => {
      unsubscribe?.();
    };
  }, []);

  const isUpdating = updateState.phase !== "idle";

  useEffect(() => {
    if (!minTimeElapsed || isUpdating) return;

    setFading(true);
    const dismissTimer = setTimeout(() => {
      setVisible(false);
      onDismissed?.();
    }, 500);

    return () => {
      clearTimeout(dismissTimer);
    };
  }, [minTimeElapsed, isUpdating, onDismissed]);

  if (!visible) return null;

  const updateLabel =
    updateState.phase === "installing"
      ? `Instalando atualização${updateState.version ? ` v${updateState.version}` : ""}...`
      : `Atualizando Cerberus${updateState.version ? ` v${updateState.version}` : ""}...`;

  return (
    <div
      className={cn("app-splash-screen", {
        "app-splash-screen--compact": compact,
        "app-splash-screen--fading": fading,
      })}
      aria-hidden="true"
    >
      <div className="app-splash-screen__content">
        <div className="app-splash-screen__logo-wrapper">
          <img
            src={cerberusAnimatedLogoUrl}
            className="app-splash-screen__logo"
            alt="Cerberus"
          />
        </div>

        <div className="app-splash-screen__persona">
          {isUpdating ? (
            <p className="app-splash-screen__update-status">
              <span>{updateLabel}</span>
              <span className="app-splash-screen__update-percent">
                {updateState.percent}%
              </span>
            </p>
          ) : (
            <p key={currentQuote} className="app-splash-screen__quote">
              {currentQuote}
            </p>
          )}
          <div className="app-splash-screen__progress-track">
            <div
              className={cn("app-splash-screen__progress-bar", {
                "app-splash-screen__progress-bar--determinate": isUpdating,
              })}
              style={
                isUpdating ? { width: `${updateState.percent}%` } : undefined
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
