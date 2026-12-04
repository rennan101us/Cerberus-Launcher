import { useEffect, useState } from "react";
import {
  FolderOpenIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import {
  Button,
  HorizontalFocusGroup,
  Typography,
  VerticalFocusGroup,
} from "../../common";

interface WebDownloadEntry {
  id: string;
  filename: string;
  url: string;
  savePath?: string;
  receivedBytes: number;
  totalBytes: number;
  state: "progressing" | "paused" | "completed" | "cancelled" | "interrupted";
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx > 1 ? 1 : 0)} ${units[idx]}`;
}

export function BigPictureWebDownloadsSection() {
  const [entries, setEntries] = useState<WebDownloadEntry[]>([]);

  useEffect(() => {
    const api = (
      window.electron as unknown as {
        webDownloads?: {
          list: () => Promise<WebDownloadEntry[]>;
          onUpdated: (cb: (items: WebDownloadEntry[]) => void) => () => void;
        };
      }
    )?.webDownloads;
    if (!api) return;

    api
      .list()
      .then((list) => {
        if (Array.isArray(list)) setEntries(list);
      })
      .catch(() => {});

    const unsub = api.onUpdated((next) => {
      if (Array.isArray(next)) setEntries(next);
    });

    return () => {
      unsub?.();
    };
  }, []);

  if (entries.length === 0) return null;

  const api = (
    window.electron as unknown as {
      webDownloads?: {
        pause: (id: string) => Promise<void>;
        resume: (id: string) => Promise<void>;
        cancel: (id: string) => Promise<void>;
        remove: (id: string) => Promise<void>;
        showInFolder: (id: string) => Promise<void>;
      };
    }
  )?.webDownloads;

  return (
    <VerticalFocusGroup
      regionId="bp-web-downloads-section"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        marginTop: 24,
      }}
    >
      <Typography variant="h4">Downloads do Navegador ({entries.length})</Typography>
      {entries.map((entry) => {
        const pct =
          entry.totalBytes > 0
            ? Math.min(100, Math.round((entry.receivedBytes / entry.totalBytes) * 100))
            : 0;
        return (
          <div
            key={entry.id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              padding: "14px 18px",
              borderRadius: 12,
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <Typography variant="h5">{entry.filename}</Typography>
              <Typography color="secondary">
                {entry.state === "completed"
                  ? `Concluído · ${formatBytes(entry.totalBytes || entry.receivedBytes)}`
                  : `${entry.state} · ${formatBytes(entry.receivedBytes)}${
                      entry.totalBytes > 0 ? ` / ${formatBytes(entry.totalBytes)} (${pct}%)` : ""
                    }`}
              </Typography>
            </div>
            <HorizontalFocusGroup
              regionId={`bp-web-dl-actions-${entry.id}`}
              style={{ display: "flex", gap: 8, flexShrink: 0 }}
            >
              {entry.state === "progressing" ? (
                <Button
                  focusId={`bp-web-dl-pause-${entry.id}`}
                  variant="secondary"
                  size="icon"
                  title="Pausar"
                  onClick={() => void api?.pause(entry.id)}
                >
                  <PauseIcon size={16} />
                </Button>
              ) : null}
              {entry.state === "paused" ? (
                <Button
                  focusId={`bp-web-dl-resume-${entry.id}`}
                  variant="primary"
                  size="icon"
                  title="Retomar"
                  onClick={() => void api?.resume(entry.id)}
                >
                  <PlayIcon size={16} />
                </Button>
              ) : null}
              {entry.state === "progressing" || entry.state === "paused" ? (
                <Button
                  focusId={`bp-web-dl-cancel-${entry.id}`}
                  variant="danger"
                  size="icon"
                  title="Cancelar"
                  onClick={() => void api?.cancel(entry.id)}
                >
                  <XCircleIcon size={16} />
                </Button>
              ) : null}
              {entry.state === "completed" ? (
                <Button
                  focusId={`bp-web-dl-folder-${entry.id}`}
                  variant="secondary"
                  size="icon"
                  title="Abrir pasta"
                  onClick={() => void api?.showInFolder(entry.id)}
                >
                  <FolderOpenIcon size={16} />
                </Button>
              ) : null}
              {entry.state !== "progressing" && entry.state !== "paused" ? (
                <Button
                  focusId={`bp-web-dl-remove-${entry.id}`}
                  variant="secondary"
                  size="icon"
                  title="Remover"
                  onClick={() => void api?.remove(entry.id)}
                >
                  <TrashIcon size={16} />
                </Button>
              ) : null}
            </HorizontalFocusGroup>
          </div>
        );
      })}
    </VerticalFocusGroup>
  );
}
