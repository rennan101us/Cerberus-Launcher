import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { TrendingGame } from "@types";
import { animateNavigationScrollForElement } from "../../../helpers";
import type { FocusOverrideTarget } from "../../../services";
import { useNavigationStore } from "../../../stores";
import { PortWatchRaceBar } from "./portwatch-race-bar";

import "./styles.scss";

const GTA_VI_HERO_IMAGE_URL =
  "https://www.rockstargames.com/VI/_next/static/media/Jason_and_Lucia_Robbery_With_Logo_landscape.0sjdgaq91u2yn.jpg?akim=1&imdensity=1&imwidth=3840";

interface HomePageHeroProps {
  featuredGame?: TrendingGame | null;
  downNavigationTarget?: FocusOverrideTarget;
  upNavigationTarget?: FocusOverrideTarget;
}

export function HomePageHero({
  downNavigationTarget,
  upNavigationTarget,
}: Readonly<HomePageHeroProps>) {
  const { i18n } = useTranslation("big_picture");
  const heroRef = useRef<HTMLElement | null>(null);
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);

  useEffect(() => {
    const hero = heroRef.current;

    if (!hero || !currentFocusId) return;

    const focusedElement = document.getElementById(currentFocusId);

    if (!focusedElement || !hero.contains(focusedElement)) return;

    animateNavigationScrollForElement(hero, { top: 0 });
  }, [currentFocusId]);

  const isEnglish = (i18n.language || "").toLowerCase().startsWith("en");
  const heroTitle = isEnglish
    ? "Already Running on PC/Mac?"
    : "Já roda no PC/Mac?";

  return (
    <section
      ref={heroRef}
      className="home-page-hero home-page-hero--gtavi"
      aria-label={heroTitle}
      data-suppress-navigation-autoscroll="true"
    >
      <div className="home-page-hero__bg-layer home-page-hero__bg-layer--base">
        <img
          src={GTA_VI_HERO_IMAGE_URL}
          alt="Grand Theft Auto VI"
          className="home-page-hero__bg home-page-hero__bg--cover"
        />
      </div>

      <div className="home-page-hero__overlay" aria-hidden="true" />

      <div className="home-page-hero__content">
        <div className="home-page-hero__main home-page-hero__main--wide">
          <h1 className="home-page-hero__gtavi-title">{heroTitle}</h1>
          <PortWatchRaceBar
            upNavigationTarget={upNavigationTarget}
            downNavigationTarget={downNavigationTarget}
          />
        </div>
      </div>
    </section>
  );
}
