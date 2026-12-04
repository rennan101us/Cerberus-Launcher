import { useMemo } from "react";
import bannerRaw from "@renderer/assets/Cerberus_Music_Banner.svg?raw";
import cerberusHappyIdleUrl from "@renderer/assets/Cerberus_Happy_Idle.svg?url";

export function MusicHeroBanner() {
  const svgMarkup = useMemo(
    () =>
      bannerRaw
        .replace(
          /href=["']Cerberus_Happy_Idle\.svg["']/g,
          `href="${cerberusHappyIdleUrl}"`
        )
        .replace(
          /<svg\b/,
          '<svg preserveAspectRatio="xMidYMid slice"'
        ),
    []
  );

  return (
    <div
      className="bp-music-hero__banner"
      aria-label="Cerberus Music Banner"
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
