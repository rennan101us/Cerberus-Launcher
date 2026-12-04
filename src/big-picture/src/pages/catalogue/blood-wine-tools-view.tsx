import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowSquareOutIcon,
  DownloadSimpleIcon,
  PlayIcon,
} from "@phosphor-icons/react";
import type { CrossOverToolWithStatus } from "@types";
import {
  Button,
  Chip,
  EmptyState,
  FocusItem,
  GridFocusGroup,
  Typography,
} from "../../components";
import {
  useBigPictureToast,
  useNavigationActions,
  useNavigationScreenActions,
} from "../../hooks";
import { useCatalogueGridNavigation } from "./use-catalogue-grid-navigation";

export function BloodWineToolsBigPictureView() {
  const [searchParams] = useSearchParams();
  const titleQuery = (searchParams.get("title") ?? "").trim().toLowerCase();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const { setFocus } = useNavigationActions();
  const [tools, setTools] = useState<CrossOverToolWithStatus[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await window.electron?.getCrossOverTools?.();
      setTools(Array.isArray(list) ? list : []);
    } catch {
      setTools([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!titleQuery) return tools;
    return tools.filter(
      (t) =>
        t.name.toLowerCase().includes(titleQuery) ||
        t.description.toLowerCase().includes(titleQuery)
    );
  }, [tools, titleQuery]);

  const selectToolCard = useCallback(
    (toolId: string) => {
      setSelectedToolId(toolId);
      window.requestAnimationFrame(() => {
        setFocus(`catalogue-tool-${toolId}-action`);
      });
    },
    [setFocus]
  );

  const exitToolCardSelection = useCallback(() => {
    if (!selectedToolId) return false;
    const restoreFocusId = `catalogue-tool-${selectedToolId}`;
    setSelectedToolId(null);
    window.requestAnimationFrame(() => {
      setFocus(restoreFocusId);
    });
    return true;
  }, [selectedToolId, setFocus]);

  useNavigationScreenActions(
    selectedToolId
      ? {
          press: {
            b: exitToolCardSelection,
          },
        }
      : {}
  );

  const handlePrimaryToolAction = useCallback(
    async (tool: CrossOverToolWithStatus) => {
      if (busyId !== null) return;
      setBusyId(tool.id);
      try {
        if (tool.installed) {
          await window.electron.launchCrossOverTool(tool.id);
          showSuccessToast(`${tool.name} iniciado`);
        } else {
          await window.electron.installCrossOverTool(tool.id);
          await load();
          showSuccessToast(`${tool.name} instalado`);
        }
      } catch {
        showErrorToast(
          tool.installed
            ? `Falha ao abrir ${tool.name}`
            : `Falha ao instalar ${tool.name}`
        );
      } finally {
        setBusyId(null);
      }
    },
    [busyId, load, showErrorToast, showSuccessToast]
  );

  const toolFocusIds = useMemo(
    () => filtered.map((tool) => `catalogue-tool-${tool.id}`),
    [filtered]
  );
  const gridOverridesById = useCatalogueGridNavigation(
    toolFocusIds,
    "catalogue-blood-wine-grid"
  );

  if (filtered.length === 0) {
    return (
      <EmptyState
        title="Nenhuma ferramenta encontrada"
        description="As ferramentas Blood Wine aparecerão aqui."
      />
    );
  }

  return (
    <GridFocusGroup
      regionId="catalogue-blood-wine-grid"
      className="catalogue-grid"
    >
      {filtered.map((tool) => {
        const cardFocusId = `catalogue-tool-${tool.id}`;
        const isSelected = selectedToolId === tool.id;
        const actionFocusId = `catalogue-tool-${tool.id}-action`;
        const linkFocusId = `catalogue-tool-${tool.id}-link`;

        const actionOverrides = isSelected
          ? {
              left: { type: "block" as const },
              right: tool.officialUrl
                ? { type: "item" as const, itemId: linkFocusId }
                : { type: "block" as const },
              up: { type: "block" as const },
              down: { type: "block" as const },
            }
          : undefined;

        const linkOverrides = isSelected
          ? {
              left: { type: "item" as const, itemId: actionFocusId },
              right: { type: "block" as const },
              up: { type: "block" as const },
              down: { type: "block" as const },
            }
          : undefined;

        const actionButton = tool.installed ? (
          <Button
            focusId={actionFocusId}
            focusable={isSelected}
            focusNavigationOverrides={actionOverrides}
            variant="primary"
            size="small"
            loading={busyId === tool.id}
            icon={<PlayIcon size={16} weight="fill" />}
            onClick={(e) => {
              e.stopPropagation();
              void handlePrimaryToolAction(tool);
            }}
          >
            Abrir
          </Button>
        ) : (
          <Button
            focusId={actionFocusId}
            focusable={isSelected}
            focusNavigationOverrides={actionOverrides}
            variant="primary"
            size="small"
            loading={busyId === tool.id}
            icon={<DownloadSimpleIcon size={16} />}
            onClick={(e) => {
              e.stopPropagation();
              void handlePrimaryToolAction(tool);
            }}
          >
            Instalar
          </Button>
        );

        const linkButton = tool.officialUrl ? (
          <Button
            focusId={linkFocusId}
            focusable={isSelected}
            focusNavigationOverrides={linkOverrides}
            variant="secondary"
            size="icon"
            aria-label={`Abrir site oficial de ${tool.name}`}
            onClick={(e) => {
              e.stopPropagation();
              void window.electron.openExternal(tool.officialUrl);
            }}
          >
            <ArrowSquareOutIcon size={16} />
          </Button>
        ) : null;

        return (
          <FocusItem
            key={tool.id}
            id={cardFocusId}
            focusable={selectedToolId === null}
            navigationOverrides={
              selectedToolId === null
                ? gridOverridesById[cardFocusId]
                : undefined
            }
            actions={{
              primary: () => selectToolCard(tool.id),
            }}
            asChild
          >
            <article
              className="catalogue-card"
              data-selected={isSelected ? "true" : undefined}
              style={
                isSelected
                  ? {
                      borderColor: "#ffffff",
                      boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.45)",
                    }
                  : undefined
              }
              onClick={() => selectToolCard(tool.id)}
            >
              <div
                className="catalogue-card__body"
                style={{ padding: 18, gap: 12 }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Typography variant="h5">{tool.name}</Typography>
                  <Chip label={tool.installed ? "Instalado" : "Disponível"} />
                </div>
                <Typography color="secondary">{tool.description}</Typography>
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    marginTop: "auto",
                    flexWrap: "wrap",
                    alignItems: "center",
                  }}
                >
                  {actionButton}
                  {linkButton}
                </div>
              </div>
            </article>
          </FocusItem>
        );
      })}
    </GridFocusGroup>
  );
}
