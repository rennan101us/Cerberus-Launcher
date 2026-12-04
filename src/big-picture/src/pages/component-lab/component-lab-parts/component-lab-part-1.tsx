import { type ReactNode } from "react";
import { Typography } from "../../../components";

export const STEAM_SAMPLE_OBJECT_ID = "2379780";

export const CARD_IMAGE =
  "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=700&q=80";

export const ALT_CARD_IMAGE =
  "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=700&q=80";

export const PROFILE_IMAGE =
  "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=160&q=80";

export const POSTER_IMAGE =
  "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=900&q=80";

export const HOVER_POSTER_IMAGE =
  "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=900&q=80";

export const SAMPLE_FREE_BYTES = Math.round(145.3 * 1024 ** 3);

export const SAMPLE_TOTAL_BYTES = 480 * 1024 ** 3;

export interface ShowcaseSectionProps {
  title: string;
  description: string;
  children: ReactNode;
}

export function ShowcaseSection({
  title,
  description,
  children,
}: Readonly<ShowcaseSectionProps>) {
  return (
    <section className="catalogue-page__section">
      <div className="catalogue-page__section-header">
        <Typography variant="h3">{title}</Typography>
        <Typography variant="body">{description}</Typography>
      </div>

      <div className="catalogue-page__section-content">{children}</div>
    </section>
  );
}
