import { EmptyState, Skeleton } from "../../components";

export function SimilarGamesSkeleton({
  title,
  limit,
}: Readonly<{ title: string; limit: number }>) {
  return (
    <section
      className="focus-carousel game-page__similar-games-skeleton"
      data-card-variant="vertical"
      aria-label={title}
      aria-busy="true"
    >
      <div className="focus-carousel__header">
        <h2 className="focus-carousel__title">{title}</h2>
        <div
          className="game-page__similar-games-skeleton-actions"
          aria-hidden="true"
        >
          <Skeleton />
          <Skeleton />
        </div>
      </div>

      <div className="focus-carousel__viewport-wrapper">
        <div className="focus-carousel__viewport">
          <div className="focus-carousel__container">
            {Array.from({ length: limit }, (_, index) => (
              <article
                className="focus-carousel__slide"
                key={`similar-game-skeleton-${index}`}
              >
                <div className="game-page__similar-games-skeleton-card">
                  <Skeleton className="game-page__similar-games-skeleton-cover" />
                  <div className="game-page__similar-games-skeleton-body">
                    <Skeleton className="game-page__similar-games-skeleton-title" />
                    <Skeleton className="game-page__similar-games-skeleton-subtitle" />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function SimilarGamesEmptyState({
  title,
  message,
}: Readonly<{ title: string; message: string }>) {
  return (
    <section className="focus-carousel game-page__similar-games-empty">
      <div className="focus-carousel__header">
        <h2 className="focus-carousel__title">{title}</h2>
      </div>

      <EmptyState
        className="game-page__similar-games-empty-state"
        title={message}
      />
    </section>
  );
}
