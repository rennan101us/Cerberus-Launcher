import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CopyIcon,
  MagnifyingGlassIcon,
  TerminalWindowIcon,
  TrashIcon,
} from "@phosphor-icons/react";
interface LogEntryItem {
  timestamp: number | string;
  level: string;
  source: string;
  message: string;
}
import {
  Button,
  Checkbox,
  EmptyState,
  HorizontalFocusGroup,
  Input,
  ScrollArea,
  Tabs,
  type TabsItem,
  Typography,
  VerticalFocusGroup,
} from "../../components";
import { useBigPictureToast, useHeaderTitle } from "../../hooks";
import "./logs.scss";

type LogFilterLevel = "all" | "step" | "info" | "success" | "warning" | "error";

const LOG_LEVEL_TABS: TabsItem<LogFilterLevel>[] = [
  { id: "bp-logs-tab-all", value: "all", label: "Todos" },
  { id: "bp-logs-tab-step", value: "step", label: "Etapas" },
  { id: "bp-logs-tab-info", value: "info", label: "Info" },
  { id: "bp-logs-tab-success", value: "success", label: "Sucesso" },
  { id: "bp-logs-tab-warning", value: "warning", label: "Avisos" },
  { id: "bp-logs-tab-error", value: "error", label: "Erros" },
];

export default function BigPictureLogsPage() {
  useHeaderTitle("Logs do Sistema");
  const { showSuccessToast } = useBigPictureToast();
  const [entries, setEntries] = useState<LogEntryItem[]>([]);
  const [level, setLevel] = useState<LogFilterLevel>("all");
  const [search, setSearch] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let mounted = true;
    window.electron
      ?.logsGetAll?.()
      .then((initial) => {
        if (mounted && Array.isArray(initial)) {
          setEntries(initial);
        }
      })
      .catch(() => {});

    const unsub = window.electron?.onNxLog?.((entry: LogEntryItem) => {
      if (!mounted) return;
      setEntries((prev) => {
        const next = [...prev, entry];
        return next.length > 1500 ? next.slice(-1500) : next;
      });
    });

    return () => {
      mounted = false;
      unsub?.();
    };
  }, []);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (level !== "all" && entry.level !== level) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q)
      );
    });
  }, [entries, level, search]);

  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [filteredEntries.length, autoScroll]);

  const handleCopy = useCallback(async () => {
    const text = filteredEntries
      .map(
        (e) =>
          `[${new Date(e.timestamp).toLocaleTimeString()}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showSuccessToast("Logs copiados para a área de transferência");
    } catch {
      // ignore clipboard errors
    }
  }, [filteredEntries, showSuccessToast]);

  const handleClear = useCallback(async () => {
    await window.electron?.logsClear?.().catch(() => {});
    setEntries([]);
    showSuccessToast("Logs limpos");
  }, [showSuccessToast]);

  return (
    <VerticalFocusGroup regionId="bp-logs-page" asChild>
      <section className="bp-logs-page">
        <HorizontalFocusGroup
          regionId="bp-logs-toolbar"
          className="bp-logs-page__toolbar"
        >
          <div className="bp-logs-page__search">
            <Input
              focusId="bp-logs-search-input"
              placeholder="Filtrar por mensagem ou módulo..."
              iconLeft={<MagnifyingGlassIcon size={18} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Typography className="bp-logs-page__count">
            {filteredEntries.length} de {entries.length} registros
          </Typography>

          <Checkbox
            focusId="bp-logs-autoscroll"
            label="Auto-scroll"
            checked={autoScroll}
            onChange={setAutoScroll}
          />

          <Button
            focusId="bp-logs-copy"
            variant="secondary"
            size="small"
            icon={<CopyIcon size={16} />}
            onClick={() => void handleCopy()}
          >
            Copiar
          </Button>

          <Button
            focusId="bp-logs-clear"
            variant="danger"
            size="small"
            icon={<TrashIcon size={16} />}
            onClick={() => void handleClear()}
          >
            Limpar
          </Button>
        </HorizontalFocusGroup>

        <Tabs
          items={LOG_LEVEL_TABS}
          value={level}
          onValueChange={setLevel}
          regionId="bp-logs-level-tabs"
        />

        <div className="bp-logs-page__console">
          {filteredEntries.length === 0 ? (
            <EmptyState
              icon={<TerminalWindowIcon size={32} />}
              title="Nenhum log encontrado"
              description="Os eventos do sistema e de execução aparecerão aqui em tempo real."
            />
          ) : (
            <ScrollArea showScrollbar>
              {filteredEntries.map((entry, idx) => (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className="bp-logs-page__entry"
                >
                  <span className="bp-logs-page__time">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                  <span
                    className={`bp-logs-page__badge bp-logs-page__badge--${entry.level}`}
                  >
                    {entry.level}
                  </span>
                  <span className="bp-logs-page__source">[{entry.source}]</span>
                  <span className="bp-logs-page__message">{entry.message}</span>
                </div>
              ))}
              <div ref={bottomRef} />
            </ScrollArea>
          )}
        </div>
      </section>
    </VerticalFocusGroup>
  );
}
