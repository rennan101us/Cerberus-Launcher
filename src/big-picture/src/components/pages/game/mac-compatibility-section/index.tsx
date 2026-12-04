import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
  ChatCircleTextIcon,
  CpuIcon,
  GaugeIcon,
  GlobeIcon,
  StarIcon,
} from "@phosphor-icons/react";
import type { LibraryGame, MacCompatibilityReport } from "@types";
import {
  Button,
  FocusItem,
  HorizontalFocusGroup,
  Typography,
  VerticalFocusGroup,
} from "../../../common";
import "./styles.scss";

export interface BpMacCompatibilitySectionProps {
  gameTitle: string;
  shop?: string;
  objectId?: string;
  game?: LibraryGame | null;
}

function getSourceLabel(source?: string): string {
  if (source === "macgamingdb") return "MacGamingDB";
  if (source === "codeweavers") return "CodeWeavers Compatibility";
  if (source === "applegamingwiki") return "AppleGamingWiki";
  return source || "Comunidade macOS";
}

export function BpMacCompatibilitySection({
  gameTitle,
  shop,
  objectId,
}: Readonly<BpMacCompatibilitySectionProps>) {
  const [report, setReport] = useState<MacCompatibilityReport | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = useCallback(
    async (forceRefresh = false) => {
      if (!gameTitle) return;
      setLoading(true);
      try {
        const steamAppId =
          shop === "steam" && objectId ? objectId : undefined;
        const data = await window.electron?.getMacCompatibility?.(
          gameTitle,
          steamAppId,
          forceRefresh
        );
        if (data) setReport(data);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    },
    [gameTitle, objectId, shop]
  );

  useEffect(() => {
    void loadReport(false);
  }, [loadReport]);

  const comments = useMemo(() => report?.comments ?? [], [report]);

  const sourceCards = useMemo(() => {
    const encoded = encodeURIComponent(gameTitle || "");
    const mgdbComment = comments.find((c) => c.source === "macgamingdb" && c.url);
    const cwComment = comments.find((c) => c.source === "codeweavers" && c.url);
    const agwComment = comments.find(
      (c) => c.source === "applegamingwiki" && c.url
    );

    return [
      {
        id: "macgamingdb",
        title: "MacGamingDB",
        subtitle: "Relatos de FPS e presets Apple Silicon",
        url:
          mgdbComment?.url ||
          `https://www.macgamingdb.app/search?q=${encoded}`,
      },
      {
        id: "codeweavers",
        title: "CodeWeavers Compatibility",
        subtitle: "Base oficial CrossOver / Blood Wine",
        url:
          cwComment?.url ||
          `https://www.codeweavers.com/compatibility?browse=&app_desc=&company=&rating=&platform=&date_start=&date_end=&name=${encoded}`,
      },
      {
        id: "applegamingwiki",
        title: "AppleGamingWiki",
        subtitle: "Guias de compatibilidade e tweaks macOS",
        url:
          agwComment?.url ||
          `https://www.applegamingwiki.com/w/index.php?search=${encoded}`,
      },
    ];
  }, [comments, gameTitle]);

  if (!gameTitle) return null;

  return (
    <VerticalFocusGroup regionId="game-mac-compat-region" asChild>
      <section className="bp-mac-compat">
        <div className="bp-mac-compat__header">
          <div className="bp-mac-compat__title-wrap">
            <Typography variant="h4">Compatibilidade macOS Blood Wine</Typography>
            <Typography color="secondary">
              Fontes da comunidade e relatos reais de desempenho em Apple Silicon
            </Typography>
          </div>

          <Button
            focusId="bp-mac-compat-refresh"
            focusNavigationOrder={0}
            variant="secondary"
            size="small"
            loading={loading}
            icon={<ArrowsClockwiseIcon size={16} />}
            onClick={() => void loadReport(true)}
          >
            Atualizar
          </Button>
        </div>

        <HorizontalFocusGroup
          regionId="game-mac-compat-sources"
          navigationOrder={1}
          asChild
        >
          <div className="bp-mac-compat__sources">
            {sourceCards.map((src, idx) => (
              <FocusItem
                key={src.id}
                id={`bp-mac-compat-source-${src.id}`}
                navigationOrder={idx}
                actions={{
                  primary: () => void window.electron?.openExternal?.(src.url),
                }}
                asChild
              >
                <button
                  type="button"
                  className="bp-mac-compat__source-card"
                  onClick={() => void window.electron?.openExternal?.(src.url)}
                >
                  <div className="bp-mac-compat__source-top">
                    <GlobeIcon size={18} />
                    <span className="bp-mac-compat__source-title">{src.title}</span>
                    <ArrowSquareOutIcon
                      size={15}
                      className="bp-mac-compat__source-ext"
                    />
                  </div>
                  <span className="bp-mac-compat__source-sub">{src.subtitle}</span>
                </button>
              </FocusItem>
            ))}
          </div>
        </HorizontalFocusGroup>

      {comments.length > 0 ? (
        <div className="bp-mac-compat__comments">
          {comments.map((comment, idx) => (
            <FocusItem
              key={`${comment.source || "src"}-${idx}`}
              id={`bp-mac-compat-comment-card-${idx}`}
              navigationOrder={10 + idx}
              actions={
                comment.url
                  ? {
                      primary: () =>
                        void window.electron?.openExternal?.(comment.url!),
                    }
                  : undefined
              }
              asChild
            >
              <article
                className="bp-mac-compat__comment-card"
                tabIndex={-1}
              >
                <div className="bp-mac-compat__comment-meta">
                  <span className="bp-mac-compat__source-pill">
                    <ChatCircleTextIcon size={13} />
                    {getSourceLabel(comment.source)}
                  </span>

                  {comment.chipset ? (
                    <span className="bp-mac-compat__spec-pill">
                      <CpuIcon size={13} />
                      {comment.chipset}
                    </span>
                  ) : null}

                  {comment.graphicsBackend ? (
                    <span className="bp-mac-compat__spec-pill">
                      {comment.graphicsBackend}
                    </span>
                  ) : null}

                  {comment.crossoverVersion ? (
                    <span className="bp-mac-compat__spec-pill">
                      Blood Wine / {comment.crossoverVersion}
                    </span>
                  ) : null}

                  {comment.fps ? (
                    <span className="bp-mac-compat__spec-pill bp-mac-compat__spec-pill--fps">
                      <GaugeIcon size={13} />
                      {comment.fps}
                    </span>
                  ) : null}

                  {comment.rating ? (
                    <span className="bp-mac-compat__spec-pill bp-mac-compat__spec-pill--rating">
                      <StarIcon size={13} weight="fill" />
                      {comment.rating}
                    </span>
                  ) : null}

                  {comment.url ? (
                    <button
                      type="button"
                      className="bp-mac-compat__comment-link"
                      onClick={() =>
                        void window.electron?.openExternal?.(comment.url!)
                      }
                    >
                      Abrir fonte <ArrowSquareOutIcon size={13} />
                    </button>
                  ) : null}
                </div>

                {comment.text ? (
                  <p className="bp-mac-compat__comment-body">{comment.text}</p>
                ) : null}
              </article>
            </FocusItem>
          ))}
        </div>
      ) : (
        <div className="bp-mac-compat__empty">
          <Typography color="secondary">
            {loading
              ? "Buscando relatos de compatibilidade macOS..."
              : "Nenhum relato encontrado ainda. Clique em Atualizar ou consulte os cards de fontes acima."}
          </Typography>
        </div>
      )}
      </section>
    </VerticalFocusGroup>
  );
}
