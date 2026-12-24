import type { CSSProperties } from "react";
import { playUiSound } from "core/audio/uiSound";
import { SETTINGS_PANEL_CLASS } from "features/settings/settingsUtils";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";
import { useTranslation } from "react-i18next";

interface SettingsAudioSectionProps {
  soundsMuted: boolean;
  soundVolume: number;
  onToggleSoundsMuted: (muted: boolean) => void;
  onChangeSoundVolume: (volume: number) => void;
}

export function SettingsAudioSection({
  soundsMuted,
  soundVolume,
  onToggleSoundsMuted,
  onChangeSoundVolume,
}: SettingsAudioSectionProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div className={SETTINGS_PANEL_CLASS}>
        <div className="flex items-center justify-between gap-[1rem]">
          <span className="text-[0.9375rem]">{t("settings.muteSounds")}</span>
          <ToggleSwitch
            label={t("settings.muteSounds")}
            checked={soundsMuted}
            onChange={(value) => {
              if (value) playUiSound("toggleOff");
              onToggleSoundsMuted(value);
              if (!value) playUiSound("toggleOn");
            }}
          />
        </div>
      </div>

      <label className={`${SETTINGS_PANEL_CLASS} flex flex-col gap-[0.625rem]`}>
        <span className="flex items-center justify-between text-[0.9375rem]">
          <span>{t("settings.soundEffectsVolume")}</span>
          <span className="text-[0.8125rem] text-[var(--wb-text-muted)]">
            {soundVolume}%
          </span>
        </span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={soundVolume}
          aria-label={t("settings.soundEffectsVolume")}
          data-cursor={soundsMuted ? "cross" : "pointer"}
          disabled={soundsMuted}
          style={{ "--wb-volume-progress": `${soundVolume}%` } as CSSProperties}
          onChange={(event) =>
            onChangeSoundVolume(Number(event.currentTarget.value))
          }
          className="wb-volume-slider"
        />
      </label>
    </div>
  );
}
