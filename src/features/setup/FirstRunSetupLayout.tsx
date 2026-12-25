import { useTranslation } from "react-i18next";
import { ChoiceMenu } from "components/molecules/ChoiceMenu";
import { LanguageFlag } from "components/atoms/LanguageFlag";
import { CustomCursor } from "components/atoms/CustomCursor";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";
import weekboxLogo from "assets/icons/weekbox-logo.png";
import { UiIcon } from "components/atoms/UiIcon";
import { formatLocalizedNumber, SUPPORTED_LANGUAGES } from "core/i18n";
import type { SupportedLanguage } from "core/i18n";
import type {
  LegacyImportProgress,
  LegacyLibraryPreview,
} from "core/native/library/libraryService";
import { useWindowControls } from "features/window/useWindowControls";
import { WindowControlsGroup } from "components/molecules/WindowControlsGroup";

export type FirstRunStep =
  "welcome" | "storage" | "migration" | "preferences" | "finish";

interface FirstRunSetupLayoutProps {
  step: FirstRunStep;
  language: SupportedLanguage;
  availableBytes: number | null;
  storageRoot: string;
  showUseDefault: boolean;
  canContinueStorage: boolean;
  storageError: string | null;
  preview: LegacyLibraryPreview | null;
  migrationError: string | null;
  detectionFailed: boolean;
  progress: LegacyImportProgress | null;
  importing: boolean;
  saving: boolean;
  finishing: boolean;
  applyingStorage: boolean;
  soundsEnabled: boolean;
  carouselEnabled: boolean;
  onLanguageChange: (language: SupportedLanguage) => void;
  onBrowseStorage: () => void;
  onUseDefault: () => void;
  onRetryStorage: () => void;
  onBrowseMigration: () => void;
  onImport: () => void;
  onStartFresh: () => void;
  onCancelImport: () => void;
  onRetryMigration: () => void;
  onBack: () => void;
  onNext: () => void;
  onContinueStorage: () => void;
  onSoundsChange: (enabled: boolean) => void;
  onCarouselChange: (enabled: boolean) => void;
  onFinish: () => void;
}

function formatBytes(value: number): string {
  if (value < 1024) return `${formatLocalizedNumber(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = value;
  let unit = -1;
  do {
    size /= 1024;
    unit += 1;
  } while (size >= 1024 && unit < units.length - 1);
  return `${formatLocalizedNumber(size, { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export function FirstRunSetupLayout({
  step,
  language,
  availableBytes,
  storageRoot,
  showUseDefault,
  canContinueStorage,
  storageError,
  preview,
  migrationError,
  detectionFailed,
  progress,
  importing,
  saving,
  finishing,
  applyingStorage,
  soundsEnabled,
  carouselEnabled,
  onLanguageChange,
  onBrowseStorage,
  onUseDefault,
  onRetryStorage,
  onBrowseMigration,
  onImport,
  onStartFresh,
  onCancelImport,
  onRetryMigration,
  onBack,
  onNext,
  onContinueStorage,
  onSoundsChange,
  onCarouselChange,
  onFinish,
}: FirstRunSetupLayoutProps) {
  const { t } = useTranslation();
  const { controls, triggerControl } = useWindowControls();
  const canGoBack = step !== "welcome" && !importing && !saving;
  const displayPath = (path: string) =>
    path.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "");

  return (
    <>
      <header
        aria-label={t("nav.titleBar")}
        className="fixed inset-x-0 top-0 z-50 flex h-[calc(3.5rem+env(safe-area-inset-top,0px))] shrink-0 select-none items-center bg-[var(--wb-bg-stage)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] pt-[env(safe-area-inset-top,0px)] text-[var(--wb-text-primary)]"
      >
        <div
          aria-hidden="true"
          data-tauri-drag-region
          className="h-full min-w-0 flex-1"
          onDoubleClick={() => void triggerControl("maximize")}
        />
        <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
      </header>
      <main className="fixed inset-x-0 bottom-0 top-[calc(3.5rem+env(safe-area-inset-top,0px))] z-40 overflow-y-auto bg-[var(--wb-bg-stage)] px-[calc(1rem+env(safe-area-inset-left,0px))] py-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pr-[calc(1rem+env(safe-area-inset-right,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] text-[var(--wb-text-primary)]">
        <div
          className={`mx-auto flex min-h-full w-full max-w-[40rem] flex-col justify-center gap-5 font-[var(--wb-font-secondary)] transition-opacity duration-300 motion-reduce:transition-none ${finishing ? "opacity-0" : "opacity-100"}`}
        >
          <section
            key={step}
            className="wb-setup-page-enter flex w-full flex-col"
          >
            {step === "welcome" && (
              <div className="mx-auto flex w-full flex-col items-center gap-8 text-center">
                <img
                  src={weekboxLogo}
                  alt="WeekBox"
                  className="h-20 w-20 object-contain"
                />
                <h1 className="font-[var(--wb-font-primary)] text-3xl text-[var(--wb-text-topbar)]">
                  {t("setup.welcome.title")}
                </h1>
                <div className="mx-auto w-full max-w-[25rem] text-left">
                  <label
                    className="mb-2 block text-sm"
                    id="setup-language-label"
                  >
                    {t("setup.welcome.language")}
                  </label>
                  <ChoiceMenu
                    value={language}
                    ariaLabel={t("setup.welcome.language")}
                    options={SUPPORTED_LANGUAGES.map((item) => ({
                      value: item.code,
                      label: item.nativeName,
                      icon: (
                        <LanguageFlag code={item.code as SupportedLanguage} />
                      ),
                    }))}
                    onChange={(value) =>
                      onLanguageChange(value as SupportedLanguage)
                    }
                    className="w-full py-[0.625rem] text-[0.875rem]"
                  />
                </div>
              </div>
            )}

            {step === "storage" && (
              <div className="mx-auto w-full max-w-[38rem] space-y-7">
                <h1 className="font-[var(--wb-font-primary)] text-2xl text-[var(--wb-text-topbar)]">
                  {t("setup.storage.title")}
                </h1>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <p
                    aria-label={t("setup.storage.path")}
                    title={storageRoot}
                    className="min-w-0 flex-1 break-all rounded-[0.5rem] bg-[var(--wb-bg-control)] px-4 py-3 text-sm text-[var(--wb-text-primary)] font-[var(--wb-font-secondary)]"
                  >
                    {storageRoot}
                  </p>
                  <button
                    type="button"
                    onClick={onBrowseStorage}
                    className="rounded-[0.5rem] bg-[var(--wb-bg-control-hover)] px-5 py-3 text-sm text-[var(--wb-text-primary)] hover:text-[var(--wb-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)]"
                  >
                    {t("setup.storage.browse")}
                  </button>
                </div>
                {availableBytes !== null && (
                  <p className="text-sm text-[var(--wb-text-muted)]">
                    {t("setup.storage.space", {
                      space: formatBytes(availableBytes),
                    })}
                  </p>
                )}
                {showUseDefault && (
                  <button
                    type="button"
                    onClick={onUseDefault}
                    className="text-left text-sm text-[var(--wb-text-muted)] hover:text-[var(--wb-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)]"
                  >
                    {t("setup.storage.default")}
                  </button>
                )}
                {storageError && (
                  <div
                    role="alert"
                    className="space-y-2 text-sm text-[var(--wb-danger)]"
                  >
                    <p>{storageError}</p>
                    <button
                      type="button"
                      onClick={onRetryStorage}
                      className="rounded-[0.5rem] bg-[var(--wb-bg-control-hover)] px-3 py-2 text-[var(--wb-text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)]"
                    >
                      {t("common.retry")}
                    </button>
                  </div>
                )}
              </div>
            )}

            {step === "migration" && (
              <div className="mx-auto w-full space-y-5 font-[var(--wb-font-secondary)]">
                <div className="text-center">
                  <h1 className="font-[var(--wb-font-primary)] text-2xl text-[var(--wb-text-topbar)]">
                    {t("setup.migration.title")}
                  </h1>
                  {!preview && (
                    <p className="mt-2 text-sm text-[var(--wb-text-muted)]">
                      {t("setup.migration.empty")}
                    </p>
                  )}
                </div>
                {preview && (
                  <div className="space-y-3 text-sm">
                    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2">
                      <p className="flex items-center gap-2">
                        <UiIcon
                          name="mods"
                          className="h-5 w-5 text-[var(--wb-accent)]"
                        />
                        {t("setup.migration.mods", {
                          count: preview.modsDetected,
                        })}
                      </p>
                      <p className="flex items-center gap-2">
                        <UiIcon
                          name="engines"
                          className="h-5 w-5 text-[var(--wb-accent)]"
                        />
                        {t("setup.migration.engines", {
                          count: preview.enginesDetected,
                        })}
                      </p>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 rounded-[0.5rem] bg-[var(--wb-bg-control)] px-3 py-2">
                      <span
                        className="min-w-0 flex-1 break-all text-left text-sm text-[var(--wb-text-primary)]"
                        title={displayPath(preview.sourcePath)}
                      >
                        {displayPath(preview.sourcePath)}
                      </span>
                      <button
                        type="button"
                        disabled={importing || saving}
                        onClick={onBrowseMigration}
                        className="flex-none rounded-[0.375rem] bg-[var(--wb-bg-control-hover)] px-2.5 py-1.5 text-xs text-[var(--wb-text-primary)] hover:text-[var(--wb-accent)] disabled:opacity-50"
                      >
                        {t("setup.migration.changeFolder")}
                      </button>
                    </div>
                    {preview.requiredSpaceBytes > 0 && (
                      <p className="text-xs text-[var(--wb-text-muted)]">
                        {t("setup.migration.requiredSpace", {
                          space: formatBytes(preview.requiredSpaceBytes),
                        })}
                      </p>
                    )}
                    <p className="text-sm text-[var(--wb-text-muted)]">
                      {t("setup.migration.summaryWarning")}
                    </p>
                  </div>
                )}
                {detectionFailed && (
                  <div
                    role="alert"
                    className="space-y-2 text-sm text-[var(--wb-danger)]"
                  >
                    <p>{t("setup.migration.detectError")}</p>
                    <button
                      type="button"
                      onClick={onRetryMigration}
                      className="rounded-[0.5rem] bg-[var(--wb-bg-control-hover)] px-3 py-2 text-[var(--wb-text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)]"
                    >
                      {t("setup.migration.retryDetection")}
                    </button>
                  </div>
                )}
                {importing && (
                  <p role="status" className="text-sm">
                    {progress
                      ? `${progress.stage}: ${progress.current} / ${progress.total}`
                      : t("setup.migration.importing")}
                  </p>
                )}
                {migrationError && (
                  <p
                    role="alert"
                    className="break-words text-sm text-[var(--wb-danger)]"
                  >
                    {migrationError}
                  </p>
                )}
              </div>
            )}

            {step === "preferences" && (
              <div className="mx-auto w-full space-y-5">
                <h1 className="font-[var(--wb-font-primary)] text-2xl text-[var(--wb-text-topbar)]">
                  {t("setup.preferences.title")}
                </h1>
                <div className="flex items-center justify-between gap-6 text-sm">
                  <span>{t("setup.preferences.sounds")}</span>
                  <ToggleSwitch
                    label={t("setup.preferences.sounds")}
                    checked={soundsEnabled}
                    onChange={onSoundsChange}
                  />
                </div>
                <div className="flex items-center justify-between gap-6 text-sm">
                  <span>{t("setup.preferences.carousel")}</span>
                  <ToggleSwitch
                    label={t("setup.preferences.carousel")}
                    checked={carouselEnabled}
                    onChange={onCarouselChange}
                  />
                </div>
                {migrationError && (
                  <p
                    role="alert"
                    className="break-words text-sm text-[var(--wb-danger)]"
                  >
                    {migrationError}
                  </p>
                )}
              </div>
            )}

            {step === "finish" && (
              <div className="mx-auto flex w-full max-w-[27rem] flex-col items-center gap-8 py-12 text-center">
                <img
                  src={weekboxLogo}
                  alt="WeekBox"
                  className="h-20 w-20 object-contain"
                />
                <h1 className="font-[var(--wb-font-primary)] text-3xl text-[var(--wb-text-topbar)]">
                  {t("setup.finish.title")}
                </h1>
                <button
                  type="button"
                  disabled={saving}
                  onClick={onFinish}
                  className="rounded-[0.5rem] bg-[var(--wb-accent)] px-6 py-3 text-sm font-semibold text-[var(--wb-bg-app)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? t("common.loading") : t("setup.finish.open")}
                </button>
              </div>
            )}
          </section>

          {step !== "finish" && (
            <footer className={`flex flex-wrap items-center gap-3 ${step === "welcome" ? "justify-center" : "justify-between"}`}>
              {canGoBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="rounded-[0.5rem] px-4 py-3 text-sm text-[var(--wb-text-muted)] hover:text-[var(--wb-text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)]"
                >
                  {t("setup.back")}
                </button>
              )}
              {step === "migration" ? (
                <div className="ml-auto flex flex-wrap justify-end gap-2">
                  {!preview && (
                    <button
                      type="button"
                      disabled={importing || saving}
                      onClick={onBrowseMigration}
                      className="rounded-[0.5rem] bg-[var(--wb-bg-control-hover)] px-4 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)] disabled:opacity-50"
                    >
                      {t("setup.migration.chooseFolder")}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      !preview || importing || saving || preview.alreadyImported
                    }
                    onClick={onImport}
                    className="rounded-[0.5rem] bg-[var(--wb-accent)] px-4 py-3 text-sm font-semibold text-[var(--wb-bg-app)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {preview?.alreadyImported
                      ? t("setup.migration.imported")
                      : t("setup.migration.importLibrary")}
                  </button>
                  {importing ? (
                    <button
                      type="button"
                      onClick={onCancelImport}
                      className="rounded-[0.5rem] bg-[var(--wb-bg-control-hover)] px-4 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)]"
                    >
                      {t("common.cancel")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={detectionFailed || saving}
                      onClick={onStartFresh}
                      className="rounded-[0.5rem] bg-[var(--wb-bg-control-hover)] px-4 py-3 text-sm text-[var(--wb-text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {t("setup.migration.startFresh")}
                    </button>
                  )}
                </div>
              ) : step === "storage" ? (
                <button
                  type="button"
                  disabled={applyingStorage || !canContinueStorage}
                  onClick={onContinueStorage}
                  className="rounded-[0.5rem] bg-[var(--wb-accent)] px-5 py-3 text-sm font-semibold text-[var(--wb-bg-app)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {applyingStorage ? t("common.loading") : t("setup.next")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={importing || saving}
                  onClick={onNext}
                  className="rounded-[0.5rem] bg-[var(--wb-accent)] px-5 py-3 text-sm font-semibold text-[var(--wb-bg-app)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--wb-text-primary)] disabled:opacity-50"
                >
                  {t("setup.next")}
                </button>
              )}
            </footer>
          )}
        </div>
      </main>
      <CustomCursor />
    </>
  );
}
