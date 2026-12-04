import cn from "classnames";
import { CatalogueCardShell, type CatalogueCardProps } from "./card-shell";
import { CatalogueCoverImage } from "./cover-image";

export function CatalogueStandardCard({
  game,
  navigationOverrides,
  cardOrientation = "horizontal",
  onOpenContextMenu,
}: Readonly<CatalogueCardProps>) {
  return (
    <CatalogueCardShell
      game={game}
      navigationOverrides={navigationOverrides}
      onOpenContextMenu={onOpenContextMenu}
      className={cn({
        "catalogue-card--vertical": cardOrientation === "vertical",
      })}
      imageContent={
        <CatalogueCoverImage
          game={{
            shop: game.shop,
            objectId: game.objectId,
            title: game.title,
            libraryImageUrl: game.libraryImageUrl,
            coverImageUrl: (game as { coverImageUrl?: string | null }).coverImageUrl,
          }}
          title={game.title}
          orientation={cardOrientation}
        />
      }
    />
  );
}
