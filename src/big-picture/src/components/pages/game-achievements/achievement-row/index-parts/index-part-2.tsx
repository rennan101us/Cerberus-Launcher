import { formatAchievementUnlockDateTime, getAchievementKey } from "@shared";
import cn from "classnames";
import { useTranslation } from "react-i18next";
import { FocusItem } from "../../../../common";
import { getAchievementRowId } from "../../navigation";
import { AchievementRowIcon, AchievementRowInfo, AchievementRowSouvenir, AchievementRowStats, AchievementRowStatus } from "./index-part-1";
import type { AchievementRowProps } from "./index-part-1";

export function AchievementRow({
  achievement,
  concealed = false,
  revealed = false,
  showPoints = false,
  stealFocusOnAppear = false,
  navigationOrder,
  navigationOverrides,
  onSouvenirActivate,
  onReveal,
  virtualRow,
}: Readonly<AchievementRowProps>) {
  const { t, i18n } = useTranslation("achievement");
  const unlockedAt =
    achievement.unlockTime == null
      ? undefined
      : formatAchievementUnlockDateTime(achievement.unlockTime, i18n.language);
  const hasSouvenir = Boolean(achievement.unlocked && achievement.imageUrl);
  const revealAchievement =
    concealed && onReveal ? () => onReveal(achievement) : undefined;
  const viewSouvenir =
    hasSouvenir && onSouvenirActivate
      ? () => onSouvenirActivate(achievement)
      : undefined;

  return (
    <FocusItem
      id={getAchievementRowId(getAchievementKey(achievement))}
      actions={{ primary: revealAchievement ?? viewSouvenir ?? "off" }}
      navigationOrder={navigationOrder}
      navigationOverrides={navigationOverrides}
      stealFocusOnAppear={stealFocusOnAppear}
      asChild
    >
      <li
        {...virtualRow}
        className={cn("game-achievements-row", {
          "game-achievements-row--unlocked": achievement.unlocked,
          "game-achievements-row--concealed": concealed,
          "game-achievements-row--revealed": revealed,
        })}
      >
        <AchievementRowIcon achievement={achievement} concealed={concealed} />

        <AchievementRowInfo
          achievement={achievement}
          concealed={concealed}
          unlockedAt={unlockedAt}
        />

        <div className="game-achievements-row__meta">
          {hasSouvenir ? (
            <AchievementRowSouvenir
              achievement={achievement}
              onActivate={onSouvenirActivate}
            />
          ) : null}

          <AchievementRowStats
            achievement={achievement}
            showPoints={showPoints}
          />

          <AchievementRowStatus
            unlocked={achievement.unlocked}
            unlockedAt={unlockedAt}
          />
        </div>

        {revealAchievement ? (
          <button
            type="button"
            className="game-achievements-row__reveal-button"
            onClick={revealAchievement}
            aria-label={t("select_to_reveal")}
            tabIndex={-1}
          />
        ) : null}
      </li>
    </FocusItem>
  );
}
