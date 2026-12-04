import "./general.scss";

import { BehaviorSection } from "./behavior-section";
import { BigPictureSettingsSection } from "./big-picture";
import { ChromeOpacitySection } from "./chrome-opacity-section";
import { HighlightThemeSection } from "./highlight-theme-section";
import { LanguageSection } from "./language-section";
import { BEHAVIOR_SECTION_REGION_ID } from "./settings-navigation";

interface SettingsSectionProps {
  className?: string;
}

export function GeneralSettingsSection({
  className,
}: Readonly<SettingsSectionProps>) {
  return (
    <div
      className={
        className
          ? `general-settings-section ${className}`
          : "general-settings-section"
      }
    >
      <LanguageSection />
      <BehaviorSection />
      <BigPictureSettingsSection
        includeStartup={false}
        firstItemUpTarget={{
          type: "region",
          regionId: BEHAVIOR_SECTION_REGION_ID,
          entryDirection: "up",
          preferRememberedFocus: true,
        }}
        lastItemDownTarget={{
          type: "region",
          regionId: "settings-general-highlight-grid",
          entryDirection: "down",
          preferRememberedFocus: false,
        }}
      />
      <HighlightThemeSection />
      <ChromeOpacitySection />
    </div>
  );
}
