import type { CarouselCardItem } from "core/types/carousel";
import { useTranslation } from "react-i18next";
import type { LibraryCollection } from "core/native/library/libraryService";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.webp";
import { UiIcon } from "components/atoms/UiIcon";

export function ModDetailsModal({
  item,
  onClose,
}: {
  item: CarouselCardItem;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-details-title"
        className="w-full max-w-[32rem] overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <img
          src={item.image}
          alt=""
          className="block aspect-video w-full object-cover"
        />
        <div className="flex items-start justify-between gap-[1rem] p-[1.25rem]">
          <div>
            <h2 id="library-details-title" className="text-[1.25rem]">
              {item.title}
            </h2>
            <p className="mt-[0.375rem] text-[0.875rem] text-[var(--wb-text-muted)]">
              {t("library.ui.by", {
                author: item.author ?? t("library.ui.unknownCreator"),
              })}
            </p>
          </div>
          <button
            type="button"
            aria-label={t("nav.closeDetails")}
            className="rounded-[0.375rem] border-0 bg-transparent px-[0.5rem] py-[0.25rem] text-[1.25rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
            onClick={onClose}
          >
            <UiIcon name="close" className="mx-auto h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  );
}

export function ModImportDialog({
  archive,
  importName,
  copyImport,
  onNameChange,
  onCopyChange,
  onCancel,
  onSubmit,
}: {
  archive: boolean;
  importName: string;
  copyImport: boolean;
  onNameChange: (name: string) => void;
  onCopyChange: (copy: boolean) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[210] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-import-title"
        className="w-full max-w-[28rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="library-import-title" className="text-[1.125rem]">
          {t("library.importChoice.title")}
        </h2>
        <label className="mt-[1rem] block text-[0.8125rem] text-[var(--wb-text-muted)]">
          {t("manage.modName")}
          <input
            autoFocus
            value={importName}
            onChange={(event) => onNameChange(event.target.value)}
            className="mt-[0.375rem] w-full rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.625rem] text-[0.9375rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
          />
        </label>
        {!archive && (
          <label className="mt-[0.875rem] flex items-center gap-[0.5rem] text-[0.875rem]">
            <input
              type="checkbox"
              checked={copyImport}
              onChange={(event) => onCopyChange(event.target.checked)}
            />
            {t("library.ui.copyFiles")}
          </label>
        )}
        <div className="mt-[1.25rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={!importName.trim()}
            onClick={onSubmit}
            className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.875rem] py-[0.625rem] text-[0.8125rem] text-[var(--wb-bg-surface)] disabled:opacity-50"
          >
            {t("library.importChoice.title")}
          </button>
        </div>
      </section>
    </div>
  );
}

export function ModImportSourceDialog({
  fileName,
  onGameBanana,
  onLocal,
  onCancel,
}: {
  fileName: string;
  onGameBanana: () => void;
  onLocal: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[210] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-import-source-title"
        className="w-full max-w-[28rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="library-import-source-title" className="text-[1.125rem]">
          {t("library.importChoice.title")}
        </h2>
        <p className="mt-[0.375rem] truncate text-[0.8125rem] text-[var(--wb-text-muted)]">
          {fileName}
        </p>
        <div className="mt-[1rem] grid grid-cols-2 gap-[0.625rem]">
          <button
            type="button"
            onClick={onGameBanana}
            className="flex min-h-[6rem] flex-col items-center justify-center gap-[0.625rem] rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)] p-[1.25rem] text-[0.875rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
          >
            <img
              src={gamebananaServiceIcon}
              alt=""
              className="h-[2rem] w-[2rem] object-contain"
            />
            {t("manage.linkGameBanana")}
          </button>
          <button
            type="button"
            onClick={onLocal}
            className="flex min-h-[6rem] flex-col items-center justify-center gap-[0.625rem] rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)] p-[1.25rem] text-[0.875rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
          >
            <UiIcon name="folder" className="h-[2rem] w-[2rem]" />
            {t("library.ui.localMod")}
          </button>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="mt-[1rem] block ml-auto rounded-[0.375rem] bg-transparent px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
        >
          {t("common.cancel")}
        </button>
      </section>
    </div>
  );
}

export function RemoveModDialog({
  name,
  managed,
  onCancel,
  onConfirm,
}: {
  name: string;
  managed: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[210] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-remove-title"
        className="w-full max-w-[28rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="library-remove-title" className="text-[1.125rem]">
          {t("library.ui.removeModQuestion")}
        </h2>
        <p className="mt-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">
          {managed
            ? t("library.ui.managedModNote", { name })
            : t("library.ui.removedModNote", { name })}
        </p>
        <div className="mt-[1.25rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-[0.375rem] bg-[var(--wb-danger)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            {t("common.remove")}
          </button>
        </div>
      </section>
    </div>
  );
}

export function CollectionDialog({
  mode,
  target,
  name,
  onNameChange,
  onCancel,
  onConfirm,
}: {
  mode: "new" | "rename" | "delete";
  target: LibraryCollection | null;
  name: string;
  onNameChange: (name: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[220] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="collection-dialog-title"
        className="w-full max-w-[26rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="collection-dialog-title" className="text-[1.125rem]">
          {mode === "new"
            ? t("library.ui.newCollection")
            : mode === "rename"
              ? t("library.ui.renameCollection")
              : t("library.ui.deleteCollectionQuestion")}
        </h2>
        {mode === "delete" ? (
          <p className="mt-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {t("library.ui.deletedCollectionNote", {
              name: target?.name ?? "",
            })}
          </p>
        ) : (
          <label className="mt-[0.75rem] block text-[0.75rem] text-[var(--wb-text-muted)]">
            {t("library.ui.collectionName")}
            <input
              autoFocus
              value={name}
              maxLength={80}
              onChange={(event) => onNameChange(event.target.value)}
              className="mt-[0.3rem] w-full rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
            />
          </label>
        )}
        <div className="mt-[1rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.5rem] text-[0.8125rem]"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={mode !== "delete" && !name.trim()}
            onClick={onConfirm}
            className={`rounded-[0.375rem] px-[0.75rem] py-[0.5rem] text-[0.8125rem] disabled:opacity-50 ${
              mode === "delete"
                ? "bg-[var(--wb-danger)] text-[var(--wb-bg-app)]"
                : "bg-[var(--wb-accent)] text-[var(--wb-bg-app)]"
            }`}
          >
            {mode === "delete" ? t("common.remove") : t("common.save")}
          </button>
        </div>
      </section>
    </div>
  );
}
