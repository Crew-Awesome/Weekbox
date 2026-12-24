import { playUiSound } from "core/audio/uiSound";
import { SETTINGS_PANEL_CLASS } from "features/settings/settingsUtils";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";
import { useTranslation } from "react-i18next";

interface SettingsBehaviorSectionProps {
  hideOnLaunch: boolean;
  carouselAutoPlay: boolean;
  onToggleHideOnLaunch: (enabled: boolean) => void;
  onToggleCarouselAutoPlay: (enabled: boolean) => void;
}

export function SettingsBehaviorSection({
  hideOnLaunch,
  carouselAutoPlay,
  onToggleHideOnLaunch,
  onToggleCarouselAutoPlay,
}: SettingsBehaviorSectionProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div
        className={`${SETTINGS_PANEL_CLASS} flex items-center justify-between gap-[1rem]`}
      >
        <div className="min-w-0">
          <p className="text-[0.9375rem]">{t("settings.hideWhilePlaying")}</p>
        </div>
        <ToggleSwitch
          label={t("settings.hideWhilePlaying")}
          checked={hideOnLaunch}
          onChange={(value) => {
            playUiSound(value ? "toggleOn" : "toggleOff");
            onToggleHideOnLaunch(value);
          }}
        />
      </div>
      <div
        className={`${SETTINGS_PANEL_CLASS} flex items-center justify-between gap-[1rem]`}
      >
        <div className="min-w-0">
          <p className="text-[0.9375rem]">{t("settings.carouselAutoPlay")}</p>
        </div>
        <ToggleSwitch
          label={t("settings.carouselAutoPlay")}
          checked={carouselAutoPlay}
          onChange={(value) => {
            playUiSound(value ? "toggleOn" : "toggleOff");
            onToggleCarouselAutoPlay(value);
          }}
        />
      </div>
    </div>
  );
}
