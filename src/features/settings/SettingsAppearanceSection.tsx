import { playUiSound } from "core/audio/uiSound";
import { SETTINGS_PANEL_CLASS } from "features/settings/settingsUtils";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";
import { useTranslation } from "react-i18next";

interface SettingsAppearanceSectionProps {
  keepTheme: boolean;
  christmasThemeEnabled: boolean;
  onToggleKeepTheme: (enabled: boolean) => void;
  onToggleChristmasTheme: (enabled: boolean) => void;
}

export function SettingsAppearanceSection({
  keepTheme,
  christmasThemeEnabled,
  onToggleKeepTheme,
  onToggleChristmasTheme,
}: SettingsAppearanceSectionProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div
        className={`${SETTINGS_PANEL_CLASS} flex items-center justify-between gap-[1rem]`}
      >
        <span className="text-[0.9375rem]">{t("settings.keepTheme")}</span>
        <ToggleSwitch
          label={t("settings.keepCharacterTheme")}
          checked={keepTheme}
          onChange={(value) => {
            playUiSound(value ? "toggleOn" : "toggleOff");
            onToggleKeepTheme(value);
          }}
        />
      </div>

      <div
        className={`${SETTINGS_PANEL_CLASS} flex items-center justify-between gap-[1rem]`}
      >
        <span className="text-[0.9375rem]">{t("settings.christmasTheme")}</span>
        <ToggleSwitch
          label={t("settings.christmasTheme")}
          checked={christmasThemeEnabled}
          onChange={(value) => {
            playUiSound(value ? "toggleOn" : "toggleOff");
            onToggleChristmasTheme(value);
          }}
        />
      </div>
    </div>
  );
}
