import type React from "react";
import { Typography } from "../../components";
import {
  getDownloadCoverImageUrl,
  type BigPictureActiveDownloadItem,
  type BigPictureDownloadListItem,
} from "./use-big-picture-downloads-page-data";

export function buildPreviewRowItemFromListItem(
  item: BigPictureDownloadListItem,
  placement: "queue" | "paused"
): BigPictureDownloadListItem {
  if (placement === "queue") {
    return {
      ...item,
      statusLabel: "Queued",
      statusTone: "default",
      progress: item.progress ?? item.game.download?.progress ?? 0,
      trailingLabel: item.sizeLabel ?? item.trailingLabel,
      secondaryLabel: item.transferLabel ?? item.secondaryLabel,
      rightStatusLabel: null,
    };
  }

  return {
    ...item,
    statusLabel: "Paused",
    statusTone: "paused",
    progress: item.progress ?? item.game.download?.progress ?? 0,
    trailingLabel: item.progressLabel ?? item.trailingLabel,
    secondaryLabel: item.transferLabel ?? item.secondaryLabel,
    rightStatusLabel: null,
  };
}

export function buildPreviewRowItemFromActive(
  item: BigPictureActiveDownloadItem,
  placement: "queue" | "paused"
): BigPictureDownloadListItem {
  return {
    id: item.id,
    title: item.title,
    href: item.href,
    coverImageUrl: getDownloadCoverImageUrl(item.game),
    metaLabel: item.metaLabel,
    statusLabel: placement === "queue" ? "Queued" : "Paused",
    statusTone: placement === "queue" ? "default" : "paused",
    progress: item.progress,
    trailingLabel: placement === "queue" ? item.sizeLabel : item.progressLabel,
    secondaryLabel: item.transferLabel ?? item.sizeLabel,
    rightStatusLabel: null,
    progressLabel: item.progressLabel,
    transferLabel: item.transferLabel,
    speedLabel: item.speedLabel,
    etaLabel: item.etaLabel,
    sizeLabel: item.sizeLabel,
    seedAction: null,
    canRemove: false,
    canMoveUp: false,
    canMoveDown: false,
    game: item.game,
  };
}

export function buildPreviewHeroItemFromListItem(
  item: BigPictureDownloadListItem
): BigPictureActiveDownloadItem {
  const progress = item.game.download?.progress ?? 0;

  return {
    id: item.id,
    title: item.title,
    href: item.href,
    coverImageUrl: item.coverImageUrl,
    metaLabel: item.metaLabel,
    statusLabel: item.statusLabel,
    statusTone: item.statusTone,
    progress,
    progressLabel: item.progressLabel ?? "0%",
    transferLabel: item.transferLabel ?? item.sizeLabel ?? item.trailingLabel,
    speedLabel: item.speedLabel ?? "Ready when dropped",
    etaLabel: item.etaLabel ?? null,
    sizeLabel: item.sizeLabel ?? item.trailingLabel,
    pauseOrResumeAction: "pause",
    canPauseOrResume: true,
    canMoveFromHero: true,
    canPromoteToHero: true,
    game: item.game,
  };
}

export function Section({
  title,
  children,
  count,
}: Readonly<{
  title: string;
  children: React.ReactNode;
  count: number;
}>) {
  return (
    <section className="downloads-page__section">
      <div className="downloads-page__section-header">
        <Typography variant="h4" className="downloads-page__section-title">
          {title}
        </Typography>
        <Typography variant="h3" className="downloads-page__section-count">
          {count}
        </Typography>
      </div>
      {children}
    </section>
  );
}
