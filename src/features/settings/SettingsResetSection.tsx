import { useTranslation } from "react-i18next";
import {
  SETTINGS_ACTION_CLASS,
  SETTINGS_PANEL_CLASS,
} from "features/settings/settingsUtils";

export type ResetAction = "settings" | "cache" | "mods" | "engines" | "factory";

interface SettingsResetSectionProps {
  mods: number;
  engines: number;
  busy: boolean;
  action: ResetAction | null;
  error: string | null;
  onChoose: (action: ResetAction) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

const ACTIONS: Array<{ id: ResetAction; title: string }> = [
  { id: "settings", title: "settings.resetSettings" },
  { id: "cache", title: "settings.clearCache" },
  { id: "mods", title: "settings.deleteAllMods" },
  { id: "engines", title: "settings.deleteAllEngines" },
  { id: "factory", title: "settings.factoryReset" },
];

const ACTION_DESCRIPTIONS: Record<"settings" | "cache", string> = {
  settings: "settings.resetSettingsDescription",
  cache: "settings.clearCacheDescription",
};

export function SettingsResetSection({
  mods,
  engines,
  busy,
  action,
  error,
  onChoose,
  onCancel,
  onConfirm,
}: SettingsResetSectionProps) {
  const { t } = useTranslation();
  const selected = ACTIONS.find((item) => item.id === action);
  const summary =
    action === "mods"
      ? t("settings.resetSummaryMods", { count: mods })
      : action === "engines"
        ? t("settings.resetSummaryEngines", { count: engines })
        : action === "factory"
          ? t("settings.resetSummaryFactory", { mods, engines })
          : action && action in ACTION_DESCRIPTIONS
            ? t(ACTION_DESCRIPTIONS[action as "settings" | "cache"])
            : undefined;

  return (
    <div className="flex flex-col gap-[0.625rem]">
      <section
        className={`${SETTINGS_PANEL_CLASS} flex flex-col gap-[0.375rem]`}
      >
        {ACTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={busy}
            className={`rounded-[0.375rem] px-[0.75rem] py-[0.5rem] text-left text-[0.8125rem] disabled:opacity-50 ${item.id === "settings" || item.id === "cache" ? "bg-[var(--wb-bg-control-hover)] text-[var(--wb-text-primary)] hover:text-[var(--wb-accent)]" : "bg-[var(--wb-bg-control)] text-[var(--wb-danger)] hover:bg-[var(--wb-bg-control-hover)]"}`}
            onClick={() => onChoose(item.id)}
          >
            {t(item.title)}
          </button>
        ))}
      </section>
      {error && (
        <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">
          {error}
        </p>
      )}
      {selected && (
        <div
          className="fixed inset-0 z-[1100] grid place-items-center bg-black/65 p-[1rem]"
          onClick={onCancel}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-reset-title"
            className="w-full max-w-[25rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="settings-reset-title" className="text-[1rem]">
              {t("settings.confirmResetTitle", { action: t(selected.title) })}
            </h3>
            <p className="mt-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
              {summary}
            </p>
            <div className="mt-[1rem] flex justify-end gap-[0.5rem]">
              <button
                type="button"
                disabled={busy}
                className={SETTINGS_ACTION_CLASS}
                onClick={onCancel}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-[0.375rem] bg-[var(--wb-danger)] px-[0.875rem] py-[0.625rem] text-[0.8125rem] text-[var(--wb-bg-app)] disabled:opacity-50"
                onClick={onConfirm}
              >
                {busy ? t("settings.resetBusy") : t("settings.confirmAction")}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
