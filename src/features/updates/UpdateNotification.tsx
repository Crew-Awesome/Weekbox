import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  cancelActivityWarning,
  checkForUpdates,
  confirmApplyDownloadedUpdate,
  downloadUpdate,
  getUpdateState,
  initializeUpdateVersion,
  laterUpdate,
  requestApplyDownloadedUpdate,
  restartUpdatedWeekBox,
  subscribeToUpdates,
  useAutomaticUpdateChecks,
} from "core/native/updates/updateService";
import { UpdateActivityDialog } from "features/updates/UpdateActivityDialog";

export function UpdateNotification() {
  const { t } = useTranslation();
  const state = useSyncExternalStore(
    subscribeToUpdates,
    getUpdateState,
    getUpdateState,
  );

  useEffect(() => {
    let active = true;
    void initializeUpdateVersion().then(() => {
      if (active && useAutomaticUpdateChecks()) void checkForUpdates();
    });
    return () => {
      active = false;
    };
  }, []);

  if (
    (!state.update && state.phase !== "restart-required") ||
    state.dismissed
  ) {
    return state.activityWarning ? (
      <UpdateActivityDialog
        activity={state.activityWarning}
        onCancel={cancelActivityWarning}
        onConfirm={() => void confirmApplyDownloadedUpdate()}
      />
    ) : null;
  }
  return (
    <>
      <aside
        className="fixed bottom-4 right-4 z-[1200] w-[min(26rem,calc(100vw-2rem))] rounded-[0.75rem] border border-[var(--wb-border-subtle)] bg-[var(--wb-bg-surface)] p-4 text-[var(--wb-text-topbar)] shadow-2xl"
        role="status"
      >
        <h2 className="text-sm font-semibold">
          {state.update
            ? t("updates.updateAvailable")
            : t("updates.restartRequired")}
        </h2>
        {state.update && (
          <p className="mt-1 text-xs text-[var(--wb-text-muted)]">
            {t("updates.available", { version: state.update.version })}
          </p>
        )}
        {state.update?.body && (
          <p className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap font-[var(--wb-font-secondary)] text-xs text-[var(--wb-text-muted)]">
            {state.update.body}
          </p>
        )}
        {state.phase === "downloading" && (
          <div className="mt-3">
            <p className="text-xs text-[var(--wb-text-muted)]">
              {state.progress !== null
                ? t("updates.progress", { percent: state.progress })
                : t("updates.downloading")}
            </p>
            <progress
              aria-label={t("updates.downloadProgress")}
              max={100}
              value={state.progress ?? undefined}
              className="mt-1 h-[0.375rem] w-full accent-[var(--wb-accent)]"
            />
          </div>
        )}
        {state.phase === "restart-required" && (
          <p className="mt-2 text-xs text-[var(--wb-text-muted)]">
            {t("updates.restartRequired")}
          </p>
        )}
        {state.error && (
          <div role="alert" className="mt-2 text-xs text-[var(--wb-danger)]">
            <p>{t("updates.error")}</p>
            <details className="mt-1 text-[var(--wb-text-muted)]">
              <summary className="cursor-pointer">
                {t("updates.errorDetails")}
              </summary>
              <pre className="mt-1 max-h-20 overflow-auto whitespace-pre-wrap break-all">
                {state.error}
              </pre>
            </details>
          </div>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            disabled={state.phase === "installing"}
            className="rounded px-3 py-1.5 text-xs text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] disabled:opacity-50"
            onClick={laterUpdate}
          >
            {t("updates.later")}
          </button>
          {state.phase === "restart-required" ? (
            <button
              type="button"
              onClick={() => void restartUpdatedWeekBox()}
              className="rounded bg-[var(--wb-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--wb-bg-app)]"
            >
              {t("updates.restartApply")}
            </button>
          ) : (
            <button
              type="button"
              disabled={
                state.phase === "downloading" ||
                state.phase === "installing" ||
                state.phase === "checking" ||
                state.phase === "confirming"
              }
              onClick={() =>
                void (state.phase === "downloaded"
                  ? requestApplyDownloadedUpdate()
                  : downloadUpdate())
              }
              className="rounded bg-[var(--wb-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--wb-bg-app)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {state.phase === "downloaded"
                ? t("updates.restartApply")
                : state.phase === "error"
                  ? t("updates.retry")
                  : t("updates.updateNow")}
            </button>
          )}
        </div>
      </aside>
      {state.activityWarning && (
        <UpdateActivityDialog
          activity={state.activityWarning}
          onCancel={cancelActivityWarning}
          onConfirm={() => void confirmApplyDownloadedUpdate()}
        />
      )}
    </>
  );
}
