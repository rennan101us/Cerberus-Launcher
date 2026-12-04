import { useEffect, useRef, useState } from "react";
import { SlidersHorizontalIcon, XIcon } from "@phosphor-icons/react";
import { MusicButton } from "./music-button";

interface MusicVideoQualityProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function QualityOptions({ onClose }: { onClose: () => void }) {
  const [qualities, setQualities] = useState<string[] | null>(null);
  const [native, setNative] = useState(false);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    const loadOptions = async () => {
      const options = await window.electron.musicInlineVideoQualities();
      if (!active) return;
      setQualities(options);
      if (options.length === 0) {
        const opened = await window.electron.musicInlineVideoNativeQuality("open");
        if (active) setNative(opened);
        else if (opened) void window.electron.musicInlineVideoNativeQuality("close");
      }
    };
    void loadOptions().catch(() => {
      if (active) setQualities([]);
    });
    return () => {
      active = false;
      void window.electron.musicInlineVideoNativeQuality("close");
    };
  }, []);

  useEffect(() => {
    const syncBounds = () => window.dispatchEvent(new Event("cerberus:music-video-layout"));
    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    if (panel.current) observer.observe(panel.current);
    return () => {
      observer.disconnect();
      syncBounds();
    };
  }, []);

  return (
    <aside
      ref={panel}
      className="bp-music-queue-popover bp-music-video-quality"
      role="dialog"
      aria-label="Qualidade do vídeo"
    >
      <div className="bp-music-queue-popover__head">
        <strong>Qualidade do vídeo</strong>
        <MusicButton
          className="bp-music-queue-popover__close"
          aria-label="Fechar qualidade"
          onClick={onClose}
        >
          <XIcon size={15} />
        </MusicButton>
      </div>
      <div className="bp-music-queue-popover__list">
        {qualities?.map((quality) => (
          <MusicButton
            key={quality}
            className="bp-music-queue-popover__item"
            onClick={async () => {
              if (await window.electron.musicSelectInlineVideoQuality(quality)) onClose();
              else setNative(await window.electron.musicInlineVideoNativeQuality("open"));
            }}
          >
            {quality}
          </MusicButton>
        ))}
        {native && (
          <>
            <MusicButton className="bp-music-queue-popover__item" onClick={() => void window.electron.musicInlineVideoNativeQuality("previous")}>
              Anterior
            </MusicButton>
            <MusicButton className="bp-music-queue-popover__item" onClick={() => void window.electron.musicInlineVideoNativeQuality("next")}>
              Próxima
            </MusicButton>
            <MusicButton className="bp-music-queue-popover__item" onClick={async () => {
              if (await window.electron.musicInlineVideoNativeQuality("select")) onClose();
            }}>
              Aplicar resolução
            </MusicButton>
          </>
        )}
        {!native && !qualities?.length && (
          <p className="bp-music-queue-popover__empty" role="status">
            {qualities === null ? "Carregando resoluções…" : "Resoluções indisponíveis."}
          </p>
        )}
      </div>
    </aside>
  );
}

export function MusicVideoQuality({ open, onOpenChange }: MusicVideoQualityProps) {
  const anchor = useRef<HTMLDivElement>(null);

  return (
    <div className="bp-music-bottom-bar__queue-anchor" ref={anchor}>
      {open && <QualityOptions onClose={() => {
        onOpenChange(false);
        anchor.current?.querySelector<HTMLButtonElement>("[aria-haspopup]")?.focus();
      }} />}
      <MusicButton
        aria-label="Qualidade do vídeo"
        title="Qualidade do vídeo"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={open ? "is-on" : ""}
        onClick={() => onOpenChange(!open)}
      >
        <SlidersHorizontalIcon size={18} aria-hidden="true" />
      </MusicButton>
    </div>
  );
}
