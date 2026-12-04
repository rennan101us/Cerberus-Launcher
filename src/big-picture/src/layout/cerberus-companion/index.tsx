import { useEffect, useRef, useState } from "react";
import type { CerberusAnnouncement, CerberusSoundwaveMode } from "@types";
import type { CerberusAvatarState } from "@renderer/components/cerberus-ai-avatar";

export interface BigPictureCerberusCompanionProps {
  isChatOpen?: boolean;
  onOpenCerberusChat?: () => void;
}

function getPlatformAccentColor(): string {
  try {
    const val = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-accent")
      .trim();
    if (val) return val;
    const primary = getComputedStyle(document.documentElement)
      .getPropertyValue("--primary")
      .trim();
    if (primary) return primary;
  } catch {}
  return "#16b195";
}

function mapAgentStateToMode(state: CerberusAvatarState): CerberusSoundwaveMode {
  if (state === "speaking") return "speaking";
  if (state === "thinking") return "thinking";
  if (state === "listening") return "listening";
  return "idle";
}

/**
 * Sincroniza a janela nativa SoundwaveWindowService (móvel, escalonável e
 * sempre no topo dentro e fora do Cerberus.app) com o estado do Big Picture:
 * - Mantém a Cerberus Soundwave visível em repouso/voz (respeitando fechamento manual).
 * - Desloca automaticamente para a esquerda quando o chat acoplado abre (sem ocultar).
 * - Encaminha notificações e conquistas para o balão direcional ancorado à Cerberus.
 */
export function BigPictureCerberusCompanion({
  isChatOpen = false,
}: Readonly<BigPictureCerberusCompanionProps>) {
  const [agentState, setAgentState] = useState<CerberusAvatarState>("idle");
  const [configLoaded, setConfigLoaded] = useState(false);
  const userClosedRef = useRef(false);
  const agentStateRef = useRef<CerberusAvatarState>("idle");
  const isChatOpenRef = useRef(isChatOpen);
  isChatOpenRef.current = isChatOpen;

  useEffect(() => {
    let active = true;
    globalThis.window.electron
      ?.getAgentConfig?.()
      .then((cfg) => {
        if (!active) return;
        const raw = cfg as unknown as Record<string, unknown> | undefined;
        if (raw && raw.soundwaveStartWithApp === false) {
          userClosedRef.current = true;
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onStateChanged = (event: Event) => {
      const custom = event as CustomEvent<CerberusAvatarState>;
      if (!custom.detail) return;
      agentStateRef.current = custom.detail;
      setAgentState(custom.detail);
      if (custom.detail !== "idle") {
        userClosedRef.current = false;
      }
    };

    const stopClosed = globalThis.window.electron?.onAgentSoundwaveClosed?.(
      () => {
        userClosedRef.current = true;
      }
    );

    globalThis.window.addEventListener(
      "cerberus:agent-state-changed",
      onStateChanged
    );
    return () => {
      stopClosed?.();
      globalThis.window.removeEventListener(
        "cerberus:agent-state-changed",
        onStateChanged
      );
    };
  }, []);

  useEffect(() => {
    if (!configLoaded) return;
    if (userClosedRef.current && agentState === "idle") return;
    const mode = mapAgentStateToMode(agentState);
    void globalThis.window.electron?.updateSoundwaveState?.({
      mode,
      accentColor: getPlatformAccentColor(),
      level: mode === "speaking" ? 0.85 : mode === "thinking" ? 0.5 : 0,
      avoidRightOffset: isChatOpen ? 360 : 0,
    });
  }, [agentState, isChatOpen, configLoaded]);

  useEffect(() => {
    const electron = globalThis.window.electron;
    if (!electron) return;

    const forwardAnnouncement = (
      next: CerberusAnnouncement & {
        variant?: "success" | "error" | "warning" | "info";
        durationMs?: number;
      }
    ) => {
      if (!next?.title) return;
      if (userClosedRef.current) return;
      void electron.updateSoundwaveState?.({
        mode: mapAgentStateToMode(agentStateRef.current),
        accentColor: getPlatformAccentColor(),
        avoidRightOffset: isChatOpenRef.current ? 360 : 0,
        announcement: {
          id: next.id || `bp-sw-${Date.now()}`,
          title: next.title,
          description: next.description,
          variant: next.variant,
          durationMs: next.durationMs,
        },
      });
    };

    const stopLocal = electron.onLocalNotificationCreated?.(forwardAnnouncement);
    const stopEphemeral = electron.onCerberusAnnouncement?.(forwardAnnouncement);
    const onCustomAnnouncement = (event: Event) => {
      const detail = (event as CustomEvent<CerberusAnnouncement>).detail;
      if (detail?.title) forwardAnnouncement(detail);
    };

    globalThis.window.addEventListener(
      "cerberus:announcement",
      onCustomAnnouncement
    );

    return () => {
      stopLocal?.();
      stopEphemeral?.();
      globalThis.window.removeEventListener(
        "cerberus:announcement",
        onCustomAnnouncement
      );
    };
  }, []);

  return null;
}
