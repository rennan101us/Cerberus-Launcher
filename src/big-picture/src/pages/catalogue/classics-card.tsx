import cn from "classnames";
import { CatalogueCardShell, type CatalogueCardProps } from "./card-shell";
import { CatalogueCoverImage } from "./cover-image";

export function CatalogueClassicsCard({
  game,
  navigationOverrides,
  cardOrientation = "horizontal",
  onOpenContextMenu,
}: Readonly<CatalogueCardProps>) {
  return (
    <CatalogueCardShell
      game={game}
      navigationOverrides={navigationOverrides}
      cardOrientation={cardOrientation}
      onOpenContextMenu={onOpenContextMenu}
      className={cn("catalogue-card--classics-cover", {
        "catalogue-card--vertical": cardOrientation === "vertical",
      })}
      downloadSourcesClassName="catalogue-card__download-sources--classics-cover"
      renderEmptyDownloadSources
      imageContent={
        <CatalogueCoverImage
          game={{
            shop: game.shop,
            objectId: game.objectId,
            title: game.title,
            libraryImageUrl: game.libraryImageUrl,
            coverImageUrl: (game as { coverImageUrl?: string | null })
              .coverImageUrl,
          }}
          title={game.title}
          orientation={cardOrientation}
        />
      }
    />
  );
}
