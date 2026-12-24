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

interface SettingsStorageSectionProps {
  storageInfo: LibraryStorageInfo | null;
  transferRecovery: StorageTransferRecovery | null;
  libraryBusy: boolean;
  libraryError: string | null;
  onChangeLocation: () => void;
  onTransferAction: (action: "resume" | "rollback" | "cancel") => void;
  onOpenImport: () => void;
}

export function SettingsStorageSection({
  storageInfo,
  transferRecovery,
  libraryBusy,
  libraryError,
  onChangeLocation,
  onTransferAction,
  onOpenImport,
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
              {storageInfo.mods} mods · {storageInfo.engines} engines ·{" "}
              {formatBytes(storageInfo.registeredBytes)} installed
              {storageInfo.missingInstallations
                ? ` · ${storageInfo.missingInstallations} missing`
                : ""}
            </p>
          </>
        ) : (
          <p className="text-[0.8125rem] text-[var(--wb-text-muted)]">
            Loading storage information…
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
                {actionName === "rollback"
                  ? t("settings.rollBack")
                  : t(
                      `settings.${actionName === "cancel" ? "cancelTransfer" : actionName}`,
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
    </div>
  );
}
