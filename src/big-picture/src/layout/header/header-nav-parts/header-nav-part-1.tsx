import { BookOpenIcon, DownloadSimpleIcon, GameControllerIcon, HouseIcon, MusicNotesIcon, SquaresFourIcon, TrophyIcon } from "@phosphor-icons/react";
import { type BigPictureSidebarRouteKey } from "../../navigation";

export interface HeaderNavRoute {
  key: Extract<
    BigPictureSidebarRouteKey,
    "home" | "catalogue" | "library" | "music" | "achievements" | "downloads" | "controllers"
  >;
  labelKey: string;
  fallbackLabel: string;
  suffix: string;
  icon: typeof HouseIcon;
}

export const HEADER_NAV_ROUTES: readonly HeaderNavRoute[] = [
  {
    key: "home",
    labelKey: "Home",
    fallbackLabel: "Início",
    suffix: "",
    icon: HouseIcon,
  },
  {
    key: "catalogue",
    labelKey: "Catalogue",
    fallbackLabel: "Catálogo",
    suffix: "/catalogue",
    icon: SquaresFourIcon,
  },
  {
    key: "library",
    labelKey: "Library",
    fallbackLabel: "Biblioteca",
    suffix: "/library",
    icon: BookOpenIcon,
  },
  {
    key: "music",
    labelKey: "Music",
    fallbackLabel: "Music",
    suffix: "/music",
    icon: MusicNotesIcon,
  },
  {
    key: "achievements",
    labelKey: "Conquistas",
    fallbackLabel: "Conquistas",
    suffix: "/achievements",
    icon: TrophyIcon,
  },
  {
    key: "downloads",
    labelKey: "Download",
    fallbackLabel: "Downloads",
    suffix: "/downloads",
    icon: DownloadSimpleIcon,
  },
  {
    key: "controllers",
    labelKey: "Controles",
    fallbackLabel: "Controles",
    suffix: "/controllers",
    icon: GameControllerIcon,
  },
];

export const TRIGGER_COOLDOWN_MS = 240;

export function isNintendoGamepadName(name: string | undefined): boolean {
  if (!name) return false;
  return /nintendo|pro controller|joy-con|switch|057e/i.test(name);
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export interface HeaderNavProps {
  leftNeighborId?: string;
  rightNeighborId?: string;
}
