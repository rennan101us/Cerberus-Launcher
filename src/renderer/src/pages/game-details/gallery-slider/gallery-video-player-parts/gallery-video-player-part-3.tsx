import cn from "classnames";
import { useTranslation } from "react-i18next";
import { CheckIcon } from "@primer/octicons-react";
import { GearSix } from "@phosphor-icons/react";
import { preventFocusOnClick } from "./gallery-video-player-part-1";
import type { QualityControlProps } from "./gallery-video-player-part-2";

export function QualityControl({
  menuRef,
  options,
  selected,
  open,
  focusedIndex,
  iconSize,
  tooltipId,
  onToggle,
  onSelect,
}: Readonly<QualityControlProps>) {
  const { t } = useTranslation("game_details");

  return (
    <div className="gallery-video__quality" ref={menuRef}>
      <button
        type="button"
        className={cn(
          "gallery-video__button",
          "gallery-video__quality-button",
          {
            "gallery-video__quality-button--open": open,
          }
        )}
        onClick={onToggle}
        onMouseDown={preventFocusOnClick}
        aria-label={t("video_quality")}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tooltip-id={tooltipId}
        data-tooltip-content={t("video_quality")}
        data-tooltip-place="top"
        data-tooltip-hidden={open}
      >
        <GearSix size={iconSize} weight="fill" />
      </button>

      {open && (
        <div className="gallery-video__quality-menu" role="menu">
          <span className="gallery-video__quality-title">
            {t("video_quality")}
          </span>
          {options.map((option, optionIndex) => {
            const isSelected = option.id === selected;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                className={cn("gallery-video__quality-option", {
                  "gallery-video__quality-option--selected": isSelected,
                  "gallery-video__quality-option--focused":
                    optionIndex === focusedIndex,
                })}
                onClick={() => onSelect(option.id)}
                onMouseDown={preventFocusOnClick}
              >
                {option.label}
                {isSelected && <CheckIcon size={16} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
