import { randomUUID } from "node:crypto";
import type { CerberusActionCard, Download } from "@types";
import { isUnextractedArchive } from "../../../../shared/finished-download-step.js";
import { Downloader } from "../../../../shared/constants.js";

export interface PendingAgentInstall {
  id: string;
  gameKey: string;
  title: string;
  downloadTimestamp: number;
}

type InstallOffer = {
  message: string;
  pending?: PendingAgentInstall;
  card?: CerberusActionCard;
};

const conversationText = (text: string) =>
  text.trim()
    .replace(/^cerberus\s*[,!:]?\s+/i, "")
    .replace(/[.!?,]+$/, "")
    .trim();

export function parseAgentInstallConfirmation(text: string): "approve" | "decline" | null {
  const value = conversationText(text).toLocaleLowerCase();
  if (/^(?:n[aã]o(?:,? obrigado)?|no(?:,? thanks)?|prefiro n[aã]o|deixa pra l[aá])$/.test(value)) return "decline";
  if (/^(?:(?:sim|yes)(?:[,\s]+(?:pode instalar|instal[ae]|quero instalar|por favor|please))?|pode(?: instalar)?|confirma(?:r|do)?|confirmo|instala|instale|manda ver|go ahead|go for it|please install it)$/.test(value)) {
    return "approve";
  }
  return null;
}

export function parseAgentInstallIntent(text: string): string | null {
  const value = conversationText(text);
  const command = value.match(/^\/(?:install|instalar)(?:\s+(.*))?$/i);
  const request = value.match(
    /^(?:(?:eu\s+)?quero\s+|(?:voc[eê]\s+)?pode\s+|por\s+favor[,\s]+)?(?:instal(?:ar|a|e)|install)(?:\s+(.*))?$/i
  );
  const match = command ?? request;
  if (!match) return null;

  const title = (match[1] ?? "")
    .replace(/\s+(?:por favor|pra mim|para mim|please|for me)$/i, "")
    .replace(/^(?:(?:o|esse|este) jogo|the game|o pacote)(?:\s+|$)/i, "")
    .trim();
  return /^(?:isso|esse|este|ele|it|o jogo|the game|(?:que |j[aá] )?baixad[oa]|que (?:voc[eê] )?baixou|that I downloaded|downloaded)$/i
    .test(title) ? "" : title;
}

const finishedPackage = (download?: Download | null): download is Download =>
  Boolean(download && download.progress === 1 && download.status !== "removed" &&
    ![Downloader.Epic, Downloader.Steam, Downloader.Gog].includes(download.downloader));

const usesOwnInstallFlow = (shop: Download["shop"]) =>
  shop === "switch1" || shop === "switch2" || shop === "launchbox";

const openDownloadsCard = (english: boolean): CerberusActionCard => ({
  type: "game-action",
  title: english ? "View Downloads" : "Ver Downloads",
  data: { actionName: "open_downloads" },
});

export async function prepareAgentInstall(title: string, english: boolean): Promise<InstallOffer> {
  const level = await import("@main/level");
  const library = await import("./agent-library-games");
  const { downloadsSublevel, gamesSublevel, levelKeys } = level;

  const matches = title
    ? await library.findLibraryGameMatches(title)
    : await Promise.all(
      (await downloadsSublevel.values().all())
        .filter((download) => finishedPackage(download) && !usesOwnInstallFlow(download.shop))
        .map(async (download) => {
          const id = levelKeys.game(download.shop, download.objectId);
          const game = await gamesSublevel.get(id);
          return { id, title: game && !game.isDeleted && !game.executablePath ? game.title : undefined };
        })
    );
  const existing = matches.filter((match): match is typeof match & { title: string } =>
    Boolean(match.title)
  );

  if (!existing.length) {
    return {
      message: english ? "I couldn't find that package in Downloads." : "Não encontrei esse pacote em Downloads.",
      card: openDownloadsCard(english),
    };
  }

  if (existing.length > 1) {
    const names = Array.from(new Set(existing.map((match) => match.title)));
    return {
      message: english
        ? `Which package should I install? I found ${names.join(", ")}.`
        : `Qual pacote devo instalar? Encontrei ${names.join(", ")}.`,
      card: openDownloadsCard(english),
    };
  }

  const match = existing[0];
  if (await library.isLibraryGamePlayable(match.id)) {
    return {
      message: english ? `“${match.title}” is already ready to play.` : `“${match.title}” já está pronto para jogar.`,
      card: {
        type: "game-action",
        title: match.title,
        data: {
          gameTitle: match.title,
          actionName: "open_library_game",
          actionPayload: { gameKey: match.id, play: true },
        },
      },
    };
  }

  const download = await downloadsSublevel.get(match.id);
  if (!finishedPackage(download)) {
    return {
      message: english
        ? `There is no completed installer package for “${match.title}” in Downloads.`
        : `Não há um pacote de instalação concluído de “${match.title}” em Downloads.`,
      card: openDownloadsCard(english),
    };
  }

  if (download.extracting || download.installerRunning || usesOwnInstallFlow(download.shop)) {
    const message = download.extracting
      ? english ? `“${match.title}” is still being extracted.` : `“${match.title}” ainda está sendo extraído.`
      : download.installerRunning
        ? english ? `The installer for “${match.title}” is already running.` : `O instalador de “${match.title}” já está em execução.`
        : english ? `Open Downloads to prepare “${match.title}” for its platform.` : `Abra Downloads para preparar “${match.title}” na plataforma dele.`;
    return { message, card: openDownloadsCard(english) };
  }

  const pending = { id: randomUUID(), gameKey: match.id, title: match.title, downloadTimestamp: download.timestamp };
  const extract = isUnextractedArchive(download);
  return {
    pending,
    message: english
      ? `Can I ${extract ? "extract the package and open" : "open"} the installer for “${match.title}”?`
      : `Posso ${extract ? "extrair o pacote e abrir" : "abrir"} o instalador de “${match.title}”?`,
    card: {
      type: "game-action",
      title: match.title,
      data: {
        gameTitle: match.title,
        actionName: "run_game_installer",
        actionPayload: { installId: pending.id },
        description: english ? "Install downloaded package" : "Instalar pacote baixado",
      },
    },
  };
}

export async function executeAgentInstall(
  pending: PendingAgentInstall,
  english: boolean,
  signal?: AbortSignal
): Promise<{ ok: boolean; message: string }> {
  const cancelled = () => ({ ok: false, message: english ? "Installation request cancelled." : "Solicitação de instalação cancelada." });
  if (signal?.aborted) return cancelled();

  const { downloadsSublevel } = await import("@main/level");
  const download = await downloadsSublevel.get(pending.gameKey);
  if (!finishedPackage(download) || download.timestamp !== pending.downloadTimestamp || usesOwnInstallFlow(download.shop)) {
    return {
      ok: false,
      message: english
        ? "That download changed. Ask me to install it again."
        : "Esse download mudou. Peça para instalar de novo.",
    };
  }

  const gameTitle = `“${pending.title}”`;
  try {
    if (download.extracting) return { ok: false, message: english ? `${gameTitle} is still being extracted.` : `${gameTitle} ainda está sendo extraído.` };

    if (isUnextractedArchive(download)) {
      const { extractGameDownloadForGame } = await import("@main/events/library/extract-game-download");
      if (signal?.aborted) return cancelled();
      const extracted = await extractGameDownloadForGame(
        download.shop, download.objectId, true, pending.downloadTimestamp
      );
      if (signal?.aborted) return cancelled();
      if (!extracted) {
        return { ok: false, message: english ? `I couldn't extract ${gameTitle}.` : `Não consegui extrair ${gameTitle}.` };
      }

      const current = await downloadsSublevel.get(pending.gameKey);
      if (!finishedPackage(current) || current.timestamp !== pending.downloadTimestamp) {
        return {
          ok: false,
          message: english ? "The download changed during extraction." : "O download mudou durante a extração.",
        };
      }
    }

    const { openGameInstallerForGame } = await import("@main/events/library/open-game-installer");
    if (signal?.aborted) return cancelled();
    const result = await openGameInstallerForGame(download.shop, download.objectId, pending.downloadTimestamp);
    switch (result) {
      case "started":
        return { ok: true, message: english ? `I opened the installer for ${gameTitle}.` : `Abri o instalador de ${gameTitle}.` };
      case "already-running":
        return { ok: true, message: english ? `The installer for ${gameTitle} is already running.` : `O instalador de ${gameTitle} já está em execução.` };
      case "bottle-busy":
        return { ok: false, message: english ? "Another installer is using this Red Wine bottle. Wait for it to finish." : "Outro instalador está usando esta garrafa Red Wine. Aguarde a conclusão." };
      case "playable":
        return { ok: true, message: english ? `${gameTitle} is ready to play. Open it from the library.` : `${gameTitle} está pronto para jogar. Abra pela biblioteca.` };
      case "revealed":
        return { ok: false, message: english ? `I opened the downloaded files for ${gameTitle}. I couldn't find an installer to launch.` : `Abri os arquivos baixados de ${gameTitle}. Não encontrei um instalador para executar.` };
      case "changed":
        return { ok: false, message: english ? "That download changed. Ask me to install it again." : "Esse download mudou. Peça para instalar de novo." };
      case "missing":
        return { ok: false, message: english ? `The package for ${gameTitle} is no longer in its download folder.` : `O pacote de ${gameTitle} não está mais na pasta de downloads.` };
    }
  } catch (error) {
    const { logger } = await import("@main/services/logger");
    logger.warn("[AgentInstaller] Could not start installer", error);
  }
  return { ok: false, message: english ? `I couldn't open the installer for ${gameTitle}.` : `Não consegui abrir o instalador de ${gameTitle}.` };
}
