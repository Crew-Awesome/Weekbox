import { playUiSound } from "core/audio/uiSound";
import { SETTINGS_PANEL_CLASS } from "features/settings/settingsUtils";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";

interface SettingsBehaviorSectionProps {
  hideOnLaunch: boolean;
  onToggleHideOnLaunch: (enabled: boolean) => void;
}

export function SettingsBehaviorSection({
  hideOnLaunch,
  onToggleHideOnLaunch,
}: SettingsBehaviorSectionProps) {
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div
        className={`${SETTINGS_PANEL_CLASS} flex items-center justify-between gap-[1rem]`}
      >
        <div className="min-w-0">
          <p className="text-[0.9375rem]">Hide WeekBox while playing</p>
          <p className="mt-[0.125rem] text-[0.75rem] text-[var(--wb-text-muted)]">
            Hides the window in the background when a mod launches and reopens
            it when the mod closes.
          </p>
        </div>
        <ToggleSwitch
          label="Hide WeekBox while playing"
          checked={hideOnLaunch}
          onChange={(value) => {
            playUiSound(value ? "toggleOn" : "toggleOff");
            onToggleHideOnLaunch(value);
          }}
        />
      </div>
    </div>
  );
}
