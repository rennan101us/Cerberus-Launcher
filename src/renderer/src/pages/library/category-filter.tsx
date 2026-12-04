import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import {
  StackIcon,
  CheckIcon,
} from "@primer/octicons-react";
import { useTranslation } from "react-i18next";
import {
  MacOSLogoIcon,
  Switch1LogoIcon,
  Switch2LogoIcon,
} from "@renderer/components/platform-icons/official-platform-icons";
import { SourceIcon } from "./source-icon";
import { useCloseOnLibraryScroll } from "./use-close-on-library-scroll";
import {
  LIBRARY_DROPDOWN_COLLISION_PADDING,
  LIBRARY_DROPDOWN_SIDE_OFFSET,
} from "./library-dropdown";
import "./library-toolbar-menu.scss";
import "./category-filter.scss";

import type { LibraryCategory } from "./library-category";
export type { LibraryCategory } from "./library-category";

export function ClassicsIcon({
  size = 14,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="url(#classics-switch-gradient)"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="classics-switch-gradient"
          x1="2"
          y1="2"
          x2="22"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#f8c802" />
          <stop offset="25%" stopColor="#fc5812" />
          <stop offset="50%" stopColor="#fb0026" />
          <stop offset="75%" stopColor="#c80078" />
          <stop offset="100%" stopColor="#7300a4" />
        </linearGradient>
      </defs>
      <line x1="6" x2="10" y1="11" y2="11" />
      <line x1="8" x2="8" y1="9" y2="13" />
      <line x1="15" x2="15.01" y1="12" y2="12" />
      <line x1="18" x2="18.01" y1="10" y2="10" />
      <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
    </svg>
  );
}

interface CategoryFilterProps {
  category: LibraryCategory;
  onCategoryChange: (category: LibraryCategory) => void;
}

export function CategoryFilter({
  category,
  onCategoryChange,
}: Readonly<CategoryFilterProps>) {
  const { t } = useTranslation("library");
  const [open, setOpen] = useCloseOnLibraryScroll();

  const options: {
    value: LibraryCategory;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      value: "all",
      label: t("category_all", "Todos"),
      icon: <StackIcon size={16} />,
    },
    {
      value: "mac",
      label: "Mac (Nativo & Portes)",
      icon: <MacOSLogoIcon size={16} />,
    },
    {
      value: "steam",
      label: "Steam",
      icon: <SourceIcon source="steam" size={16} />,
    },
    {
      value: "epic",
      label: "Epic Games",
      icon: <SourceIcon source="epic" size={16} />,
    },
    {
      value: "gog",
      label: "GOG",
      icon: <SourceIcon source="gog" size={16} />,
    },
    {
      value: "switch1",
      label: "Switch 1",
      icon: <Switch1LogoIcon size={16} />,
    },
    {
      value: "switch2",
      label: "Switch 2",
      icon: <Switch2LogoIcon size={16} />,
    },
    {
      value: "xbox",
      label: "Xbox Cloud Gaming",
      icon: <SourceIcon source="xbox" size={16} />,
    },
    {
      value: "luna",
      label: "Amazon Luna",
      icon: <SourceIcon source="luna" size={16} />,
    },
    {
      value: "geforce_now",
      label: "NVIDIA GeForce NOW",
      icon: <SourceIcon source="geforce_now" size={16} />,
    },
  ];

  const currentOption = options.find((opt) => opt.value === category) || options[0];

  return (
    <DropdownMenuPrimitive.Root
      modal={false}
      open={open}
      onOpenChange={setOpen}
    >
      <DropdownMenuPrimitive.Trigger asChild>
        <button
          type="button"
          className="library-toolbar-menu__trigger library-toolbar-menu__trigger--icon"
          title={`Categoria: ${currentOption.label}`}
          aria-label={`Categoria: ${currentOption.label}`}
        >
          {currentOption.icon}
        </button>
      </DropdownMenuPrimitive.Trigger>

      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          align="start"
          sideOffset={LIBRARY_DROPDOWN_SIDE_OFFSET}
          collisionPadding={LIBRARY_DROPDOWN_COLLISION_PADDING}
          className="library-toolbar-menu__content"
        >
          <DropdownMenuPrimitive.Label className="library-toolbar-menu__label">
            Categorias da Biblioteca
          </DropdownMenuPrimitive.Label>

          <DropdownMenuPrimitive.RadioGroup
            value={category}
            onValueChange={(val) => {
              onCategoryChange(val as LibraryCategory);
              setOpen(false);
            }}
            className="library-toolbar-menu__list"
          >
            {options.map((option) => (
              <DropdownMenuPrimitive.RadioItem
                key={option.value}
                value={option.value}
                className="library-toolbar-menu__item"
              >
                {option.icon}
                <span className="library-toolbar-menu__item-label">
                  {option.label}
                </span>
                <DropdownMenuPrimitive.ItemIndicator
                  forceMount
                  className="library-toolbar-menu__item-indicator"
                >
                  <CheckIcon size={14} />
                </DropdownMenuPrimitive.ItemIndicator>
              </DropdownMenuPrimitive.RadioItem>
            ))}
          </DropdownMenuPrimitive.RadioGroup>
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
