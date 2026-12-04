import type { CerberusCatalogueTab } from "./cerberus-launcher-actions.js";
import type { CerberusActionCard } from "@types";
import type { AgentDownloadResult, CatalogueDownloadGame, DownloadSourceCandidate } from "./agent-download-sources.js";

export const isAgentDownloadRequest = (text: string) =>
  /^\/(download|baixar|fontes|sources)\b/i.test(text) ||
  /\b(baixar|baixe|baixa|fazer\s+download|quais\s+fontes)\b/i.test(text);

export function parseLibraryGameRequest(text: string): string | null {
  const slash = /^\/(?:jogar|launch|abrir)(?:\s+(.*))?$/i.exec(text.trim());
  if (slash) return slash[1]?.trim() ?? "";
  const request = /^(?:(?:abra|abrir|inicie|iniciar|rode|rodar) (?:o jogo )?|quero jogar )(.+?)[.!?]*$/i.exec(text.trim());
  return request?.[1]?.trim() ?? null;
}

const ordinals = ["primeir", "segund", "terceir", "quart", "quint", "sext"];

export function parseDownloadChoice(text: string): number | null {
  const normalized = text.toLowerCase().trim().replace(/[.!?]+$/, "");
  const choice = normalized.match(/^(?:(?:baixe|baixar|quero|escolho|escolha|opção|opcao|fonte|download)\s+)*(?:(?:o|a)\s+)?([1-6]|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa])(?:\s+(?:opção|opcao|fonte))?$/);
  if (!choice) return null;
  return /^[1-6]$/.test(choice[1]) ? Number(choice[1]) - 1 : ordinals.indexOf(choice[1].slice(0, -1));
}

export function downloadReply(
  result: AgentDownloadResult,
  title: string | undefined,
  english: boolean
): { ok: boolean; message: string } {
  const game = title ? `“${title}”` : english ? "the game" : "o jogo";
  const messages = {
    awaiting: [`${game} está aguardando a preparação no Real-Debrid. Acompanhe em Downloads.`, `${game} is awaiting preparation on Real-Debrid. Check Downloads for updates.`],
    queued: [`${game} entrou na fila de downloads.`, `${game} joined the download queue.`],
    downloading: [`O download de ${game} foi iniciado.`, `The download for ${game} has started.`],
    finished: [`O download de ${game} foi concluído. Confira o pacote em Downloads.`, `The download for ${game} finished. Check the package in Downloads.`],
    existing: [`Já existe uma entrada para ${game} em Downloads. Confira o estado por lá.`, `There is already an entry for ${game} in Downloads. Check its status there.`],
    failed: [`Não consegui confirmar a entrada de ${game} na fila. Tente a fonte novamente ou escolha outra.`, `I couldn't confirm that ${game} joined the queue. Retry this source or select another.`],
    expired: ["Essa opção não está mais disponível no chat. Peça as fontes do jogo novamente.", "This option is no longer available in chat. Ask for the game's sources again."],
  };
  return {
    ok: result.state !== "failed" && result.state !== "expired",
    message: messages[result.state][Number(english)],
  };
}

export function downloadChoices(
  title: string,
  candidates: DownloadSourceCandidate[],
  game: CatalogueDownloadGame | undefined,
  lookupFailed: boolean | undefined,
  english: boolean,
  tab: CerberusCatalogueTab
): { content: string; actionCards?: CerberusActionCard[] } {
  if (!candidates.length) {
    const gameText = title ? `“${title}”` : english ? "this game" : "esse jogo";
    return {
      content: lookupFailed
        ? english ? "I couldn't check the catalogue. Try again in a moment." : "Não consegui consultar o catálogo. Tente novamente em instantes."
        : english ? `I found no downloadable source for ${gameText}. Check the catalogue for other options.`
          : `Não encontrei uma fonte que eu consiga baixar para ${gameText}. Confira as opções no catálogo.`,
      actionCards: [{
        type: "game-action", title: english ? "Open catalogue" : "Abrir catálogo",
        data: {
          actionName: game ? "open_catalogue_game" : "open_catalogue_tab",
          actionPayload: game ? { shop: game.shop, objectId: game.objectId } : { tab: tab === "all" ? "games" : tab },
        },
      }],
    };
  }

  const lines = candidates.map((source, index) =>
    `${index + 1}. ${source.sourceName} — ${source.releaseTitle}${source.fileSize ? ` (${source.fileSize})` : ""}`);
  return {
    content: [
      english ? `Download sources for “${candidates[0].gameTitle}”. Choose an option by number.`
        : `Fontes de download para “${candidates[0].gameTitle}”. Escolha uma opção pelo número.`,
      ...lines,
    ].join("\n"),
    actionCards: candidates.map((source, index) => ({
      type: "game-action", title: `${index + 1}. ${source.sourceName}`,
      data: {
        gameTitle: source.gameTitle, status: source.fileSize ?? undefined, description: source.releaseTitle,
        actionName: "start_download_from_source", actionPayload: { sourceId: source.id },
      },
    })),
  };
}
