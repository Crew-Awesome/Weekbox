import { useTranslation } from "react-i18next";
import {
  SETTINGS_ACTION_CLASS,
  SETTINGS_PANEL_CLASS,
} from "features/settings/settingsUtils";
import type { UpdateState } from "core/native/updates/updateService";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";
import { playUiSound } from "core/audio/uiSound";

interface SettingsUpdatesSectionProps {
  state: UpdateState;
  automatic: boolean;
  onToggleAutomatic: (enabled: boolean) => void;
  onCheck: () => void;
  onUpdate: () => void;
  onLater: () => void;
}

export function SettingsUpdatesSection({
  state,
  automatic,
  onToggleAutomatic,
  onCheck,
  onUpdate,
  onLater,
}: SettingsUpdatesSectionProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div className={SETTINGS_PANEL_CLASS}>
        <p className="text-[0.9375rem]">
          {t("updates.currentVersion", { version: state.currentVersion })}
        </p>
        {state.update && (
          <p
            className="mt-1 text-xs text-[var(--wb-accent)]"
            aria-live="polite"
          >
            {t("updates.available", { version: state.update.version })}
          </p>
        )}
        <div className="mt-[0.625rem] flex items-center justify-between gap-4 text-[0.8125rem]">
          <span>{t("updates.automatic")}</span>
          <ToggleSwitch
            label={t("updates.automatic")}
            checked={automatic}
            disabled={!state.supported}
            onChange={(enabled) => {
              playUiSound(enabled ? "toggleOn" : "toggleOff");
              onToggleAutomatic(enabled);
            }}
          />
        </div>
        <div className="mt-[0.625rem] flex flex-wrap gap-[0.375rem]">
          <button
            type="button"
            className={SETTINGS_ACTION_CLASS}
            disabled={
              !state.supported ||
              state.checking ||
              state.installing ||
              state.phase === "downloading" ||
              state.phase === "confirming"
            }
            onClick={onCheck}
          >
            {state.checking ? t("updates.checking") : t("updates.check")}
          </button>
          {state.update && !state.downloaded && (
            <button
              type="button"
              className={SETTINGS_ACTION_CLASS}
              disabled={
                state.installing ||
                state.checking ||
                state.phase === "downloading" ||
                state.phase === "confirming"
              }
              onClick={onUpdate}
            >
              {t("updates.updateNow")}
            </button>
          )}
          {state.phase === "restart-required" ? (
            <button
              type="button"
              className={SETTINGS_ACTION_CLASS}
              disabled={state.installing}
              onClick={onUpdate}
            >
              {t("updates.restartApply")}
            </button>
          ) : (
            state.downloaded && (
              <button
                type="button"
                className={SETTINGS_ACTION_CLASS}
                disabled={
                  state.installing ||
                  state.checking ||
                  state.phase === "downloading" ||
                  state.phase === "confirming"
                }
                onClick={onUpdate}
              >
                {t("updates.restartApply")}
              </button>
            )
          )}
          {state.update && (
            <button
              type="button"
              className={SETTINGS_ACTION_CLASS}
              disabled={state.installing}
              onClick={onLater}
            >
              {t("updates.later")}
            </button>
          )}
        </div>
        {!state.supported && (
          <p className="mt-2 text-xs text-[var(--wb-text-muted)]">
            {t(
              state.unsupportedReason
                ? `updates.unsupported${state.unsupportedReason[0].toUpperCase()}${state.unsupportedReason.slice(1)}`
                : "updates.unsupportedPlatform",
            )}
          </p>
        )}
        {state.phase === "downloading" && (
          <p className="mt-2 text-xs text-[var(--wb-text-muted)]">
            {state.progress === null
              ? t("updates.downloading")
              : t("updates.progress", { percent: state.progress })}
          </p>
        )}
        {state.checkComplete &&
          !state.update &&
          !state.error &&
          state.phase !== "restart-required" && (
            <p className="mt-2 text-xs text-[var(--wb-text-muted)]">
              {t("updates.upToDate")}
            </p>
          )}
        {state.error && (
          <div
            role="alert"
            className="mt-2 break-words text-xs text-[var(--wb-danger)]"
          >
            <p>{t("updates.error")}</p>
            <details className="mt-1 text-[var(--wb-text-muted)]">
              <summary className="cursor-pointer">
                {t("updates.errorDetails")}
              </summary>
              <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all">
                {state.error}
              </pre>
            </details>
          </div>
        )}
      </div>
    </div>
  );
}
