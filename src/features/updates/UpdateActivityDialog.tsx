import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { UpdateActivity } from "core/native/updates/updateService";

export function UpdateActivityDialog({
  activity,
  onCancel,
  onConfirm,
}: {
  activity: UpdateActivity;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    }, 0);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    };
    const keepFocusInside = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? []);
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("keydown", keepFocusInside);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("keydown", keepFocusInside);
      previousFocus?.focus();
    };
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-[1300] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="alertdialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="update-activity-title"
        className="w-full max-w-[28rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="update-activity-title" className="text-[1.125rem]">
          {t("updates.activityTitle")}
        </h2>
        <p className="mt-[0.625rem] text-[0.875rem] text-[var(--wb-text-muted)]">
          {activity.libraryOperationActive
            ? t("updates.activityWait")
            : t("updates.activityWarning")}
        </p>
        <ul className="mt-[0.625rem] list-disc space-y-[0.25rem] pl-[1.25rem] text-[0.8125rem]">
          {activity.gameRunning && <li>{t("updates.activeGame")}</li>}
          {activity.downloadActive && <li>{t("updates.activeDownload")}</li>}
          {activity.libraryOperationActive && (
            <li>{t("updates.activeLibraryOperation")}</li>
          )}
        </ul>
        <div className="mt-[1rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="rounded-[0.375rem] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"
          >
            {t("updates.later")}
          </button>
          <button
            type="button"
            disabled={activity.libraryOperationActive}
            onClick={onConfirm}
            className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-bg-app)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("updates.continueAnyway")}
          </button>
        </div>
      </section>
    </div>
  );
}
