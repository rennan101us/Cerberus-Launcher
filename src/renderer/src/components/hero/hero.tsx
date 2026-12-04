import { Link } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "react-loading-skeleton";
import cn from "classnames";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildGameDetailsPath } from "@renderer/helpers";
import {
  HERO_FEED_ORDER,
  mergeHeroFeeds,
  type HeroFeeds,
} from "./hero-feeds";
import "./hero.scss";

const AUTO_ADVANCE_MS = 6000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function HeroArtwork({ images }: { images: string[] }) {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const image = images.find((url) => !failedImages.includes(url));

  if (!image) return null;

  return (
    <img
      key={image}
      src={image}
      alt=""
      className="hero__media"
      onError={() => setFailedImages((failed) => [...failed, image])}
    />
  );
}

export function Hero() {
  const { t } = useTranslation("home");
  const [feeds, setFeeds] = useState<HeroFeeds>({});
  const [activeKey, setActiveKey] = useState<string>();
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches
  );

  useEffect(() => {
    let cancelled = false;

    for (const source of HERO_FEED_ORDER) {
      const load = async () => {
        try {
          return source === "skidrow"
            ? await window.electron.getSkidrowTrending("monthly")
            : await window.electron.getSteamHeroFeed(source);
        } catch {
          return [];
        }
      };

      void load().then((games) => {
        if (!cancelled) setFeeds((previous) => ({ ...previous, [source]: games }));
      });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const preference = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setReduceMotion(preference.matches);
    preference.addEventListener("change", update);
    update();
    return () => preference.removeEventListener("change", update);
  }, []);

  const slides = useMemo(() => mergeHeroFeeds(feeds), [feeds]);
  const current = slides.find((slide) => slide.key === activeKey) ?? slides[0];

  // Later feeds can insert slides before the game already on screen.
  const currentKey = current?.key;
  useEffect(() => {
    if (currentKey) setActiveKey((key) => key ?? currentKey);
  }, [currentKey]);

  useEffect(() => {
    if (slides.length <= 1 || isHovered || hasFocus || reduceMotion) return;

    const timer = window.setInterval(() => {
      setActiveKey((key) => {
        const index = slides.findIndex((slide) => slide.key === key);
        return slides[(index + 1) % slides.length].key;
      });
    }, AUTO_ADVANCE_MS);

    return () => window.clearInterval(timer);
  }, [slides, isHovered, hasFocus, reduceMotion]);

  if (!current) {
    const isLoading = HERO_FEED_ORDER.some((source) => feeds[source] === undefined);
    if (isLoading) return <Skeleton className="hero" />;

    return (
      <section className="hero hero--unavailable" aria-label={t("hero_label")}>
        <p role="status">{t("hero_unavailable")}</p>
      </section>
    );
  }

  const currentIndex = slides.indexOf(current);
  const move = (offset: number) => {
    const index = (currentIndex + offset + slides.length) % slides.length;
    setActiveKey(slides[index].key);
  };

  return (
    <section
      className="hero"
      aria-label={t("hero_label")}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false);
      }}
    >
      <div className="hero__backdrop">
        <HeroArtwork key={current.key} images={current.images} />
        <Link to={buildGameDetailsPath(current)} className="hero__content">
          {current.source !== "skidrow" && (
            <span className="hero__source">
              {t(current.source === "most_played" ? "hero_most_played" : "hero_trending")}
            </span>
          )}
          <h2 className="hero__title-text">{current.title}</h2>
        </Link>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              className="hero__nav-btn hero__nav-btn--prev"
              onClick={() => move(-1)}
              aria-label={t("hero_previous")}
              title={t("hero_previous")}
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              className="hero__nav-btn hero__nav-btn--next"
              onClick={() => move(1)}
              aria-label={t("hero_next")}
              title={t("hero_next")}
            >
              <ChevronRight size={22} />
            </button>

            <div className="hero__dots">
              {slides.map((slide, index) => (
                <button
                  key={slide.key}
                  type="button"
                  className={cn("hero__dot", {
                    "hero__dot--active": index === currentIndex,
                  })}
                  onClick={() => setActiveKey(slide.key)}
                  aria-current={index === currentIndex ? "true" : undefined}
                  aria-label={slide.title}
                  title={slide.title}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
