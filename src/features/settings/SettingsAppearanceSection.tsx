import { playUiSound } from "core/audio/uiSound";
import { SETTINGS_PANEL_CLASS } from "features/settings/settingsUtils";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";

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
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div
        className={`${SETTINGS_PANEL_CLASS} flex items-center justify-between gap-[1rem]`}
      >
        <span className="text-[0.9375rem]">Keep theme</span>
        <ToggleSwitch
          label="Keep character theme"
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
        <span className="text-[0.9375rem]">Christmas Discovery theme</span>
        <ToggleSwitch
          label="Christmas Discovery theme"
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
