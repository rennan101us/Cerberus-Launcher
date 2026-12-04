import { useEffect } from "react";
import type { MouseEventHandler } from "react";
import { useNavigationIsFocused } from "../../../../stores";
import { FocusItem } from "../../focus-item";
import { FocusCarouselCard } from "./index-part-3";
import type { FocusCarouselSlideProps } from "./index-part-1";

export function FocusCarouselSlide({
  game,
  index,
  itemId,
  cardMode,
  cardVariant,
  navigationOverrides,
  onFocused,
  onActivate,
  onCardClick,
  onCarouselItemOpenContextMenu,
}: Readonly<FocusCarouselSlideProps>) {
  const isFocused = useNavigationIsFocused(itemId);

  useEffect(() => {
    if (!isFocused) return;

    onFocused();
  }, [isFocused, onFocused]);

  const handleCardContextMenu: MouseEventHandler<HTMLElement> = (event) => {
    if (!onCarouselItemOpenContextMenu) return;

    event.preventDefault();
    event.stopPropagation();
    onCarouselItemOpenContextMenu(
      game,
      { x: event.clientX, y: event.clientY },
      itemId
    );
  };

  return (
    <article className="focus-carousel__slide" data-slide-index={index}>
      <FocusItem
        id={itemId}
        actions={
          onActivate
            ? {
                primary: () => onActivate(game),
                press: {
                  y:
                    onCarouselItemOpenContextMenu != null
                      ? () => {
                          const element = document.getElementById(itemId);
                          const rect = element?.getBoundingClientRect();

                          if (rect) {
                            onCarouselItemOpenContextMenu(
                              game,
                              {
                                x: rect.left + rect.width / 2,
                                y: rect.top + rect.height / 2,
                              },
                              itemId
                            );
                          }
                        }
                      : undefined,
                },
              }
            : undefined
        }
        navigationOverrides={navigationOverrides}
      >
        <FocusCarouselCard
          cardMode={cardMode}
          cardVariant={cardVariant}
          game={game}
          isFocused={isFocused}
          onClick={onCardClick ? () => onCardClick(game) : undefined}
          onContextMenu={handleCardContextMenu}
        />
      </FocusItem>
    </article>
  );
}
