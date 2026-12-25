import type {
  LibraryStorageInfo,
  StorageTransferRecovery,
} from "core/native/library/libraryService";
import {
  SETTINGS_ACTION_CLASS,
  SETTINGS_PANEL_CLASS,
  cleanPath,
  formatBytes,
} from "features/settings/settingsUtils";
import { useTranslation } from "react-i18next";
import {
  SettingsResetSection,
  type ResetAction,
} from "features/settings/SettingsResetSection";

interface SettingsStorageSectionProps {
  storageInfo: LibraryStorageInfo | null;
  transferRecovery: StorageTransferRecovery | null;
  libraryBusy: boolean;
  libraryError: string | null;
  onChangeLocation: () => void;
  onTransferAction: (action: "resume" | "rollback" | "cancel") => void;
  onOpenImport: () => void;
  resetAction: ResetAction | null;
  resetError: string | null;
  onChooseReset: (action: ResetAction) => void;
  onCancelReset: () => void;
  onConfirmReset: () => void;
}

export function SettingsStorageSection({
  storageInfo,
  transferRecovery,
  libraryBusy,
  libraryError,
  onChangeLocation,
  onTransferAction,
  onOpenImport,
  resetAction,
  resetError,
  onChooseReset,
  onCancelReset,
  onConfirmReset,
}: SettingsStorageSectionProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-[0.625rem]">
      <div className={SETTINGS_PANEL_CLASS}>
        {storageInfo ? (
          <>
            <p className="break-all text-[0.8125rem] text-[var(--wb-text-primary)]">
              {cleanPath(storageInfo.root)}
            </p>
            <p className="mt-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
              {t("settings.modsInstalled", { count: storageInfo.mods })} ·{" "}
              {t("settings.enginesInstalled", { count: storageInfo.engines })} ·{" "}
              {t("settings.storageInstalled", {
                size: formatBytes(storageInfo.registeredBytes),
              })}
              {storageInfo.missingInstallations
                ? ` · ${t("settings.itemsMissing", { count: storageInfo.missingInstallations })}`
                : ""}
            </p>
          </>
        ) : (
          <p className="text-[0.8125rem] text-[var(--wb-text-muted)]">
            {t("settings.loadingStorage")}
          </p>
        )}
        <button
          type="button"
          disabled={libraryBusy}
          className={`${SETTINGS_ACTION_CLASS} mt-[0.625rem]`}
          onClick={onChangeLocation}
        >
          {t("settings.changeLocation")}
        </button>
      </div>

      {transferRecovery && (
        <div className={SETTINGS_PANEL_CLASS}>
          <p className="text-[0.8125rem] text-[var(--wb-text-primary)]">
            {t("settings.interruptedMove")}
          </p>
          <p className="mt-[0.25rem] break-all text-[0.6875rem] text-[var(--wb-text-muted)]">
            {cleanPath(transferRecovery.sourceRoot)} →{" "}
            {cleanPath(transferRecovery.targetRoot)}
          </p>
          <div className="mt-[0.5rem] flex flex-wrap gap-[0.375rem]">
            {(["resume", "rollback", "cancel"] as const).map((actionName) => (
              <button
                key={actionName}
                type="button"
                disabled={libraryBusy}
                onClick={() => onTransferAction(actionName)}
                className={SETTINGS_ACTION_CLASS}
              >
                {t(
                  actionName === "rollback"
                    ? "settings.rollBack"
                    : actionName === "cancel"
                      ? "settings.cancelTransfer"
                      : "settings.resume",
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <div
        className={`${SETTINGS_PANEL_CLASS} flex flex-wrap items-center justify-between gap-[0.75rem]`}
      >
        <span className="text-[0.875rem]">{t("settings.importLibrary")}</span>
        <button
          type="button"
          className={SETTINGS_ACTION_CLASS}
          onClick={onOpenImport}
        >
          {t("settings.import")}
        </button>
      </div>

      {libraryError && (
        <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">
          {libraryError}
        </p>
      )}
      <SettingsResetSection
        mods={storageInfo?.managedMods ?? 0}
        engines={storageInfo?.managedEngines ?? 0}
        busy={libraryBusy}
        action={resetAction}
        error={resetError}
        onChoose={onChooseReset}
        onCancel={onCancelReset}
        onConfirm={onConfirmReset}
      />
    </div>
  );
}
