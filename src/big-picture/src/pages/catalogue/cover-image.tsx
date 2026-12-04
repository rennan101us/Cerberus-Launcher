import { GameControllerIcon } from "@phosphor-icons/react";
import {
  useResilientGameCover,
  type CoverOrientation,
  type ResilientCoverGameInput,
} from "../../helpers/resilient-cover-image";

interface CatalogueCoverImageProps {
  game: ResilientCoverGameInput;
  title: string;
  orientation: CoverOrientation;
  className?: string;
}

export function CatalogueCoverImage({
  game,
  title,
  orientation,
  className = "catalogue-card__wide-image",
}: Readonly<CatalogueCoverImageProps>) {
  const { coverUrl, onImageError } = useResilientGameCover(game, orientation);

  if (!coverUrl) {
    return (
      <div className="catalogue-card__image-placeholder">
        <GameControllerIcon size={28} weight="duotone" />
        <span className="catalogue-card__image-placeholder-title">{title}</span>
      </div>
    );
  }

  return (
    <img
      className={className}
      src={coverUrl}
      alt={title}
      loading="lazy"
      draggable={false}
      onError={onImageError}
    />
  );
}
