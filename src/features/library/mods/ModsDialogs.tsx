import type { CarouselCardItem } from "core/types/carousel";
import type { LibraryCollection } from "core/native/library/libraryService";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.webp";

export function ModDetailsModal({
  item,
  onClose,
}: {
  item: CarouselCardItem;
  onClose: () => void;
}) {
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
              by {item.author ?? "Unknown creator"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close details"
            className="rounded-[0.375rem] border-0 bg-transparent px-[0.5rem] py-[0.25rem] text-[1.25rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
            onClick={onClose}
          >
            <svg
              viewBox="0 0 16 16"
              className="mx-auto h-4 w-4 fill-none stroke-current"
              aria-hidden="true"
            >
              <path d="m4 4 8 8M12 4l-8 8" strokeWidth="1.5" />
            </svg>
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
          Import mod
        </h2>
        <label className="mt-[1rem] block text-[0.8125rem] text-[var(--wb-text-muted)]">
          Mod name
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
            Copy files into WeekBox
          </label>
        )}
        <div className="mt-[1.25rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!importName.trim()}
            onClick={onSubmit}
            className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.875rem] py-[0.625rem] text-[0.8125rem] text-[var(--wb-bg-surface)] disabled:opacity-50"
          >
            Import mod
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
          Import mod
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
            GameBanana
          </button>
          <button
            type="button"
            onClick={onLocal}
            className="flex min-h-[6rem] flex-col items-center justify-center gap-[0.625rem] rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)] p-[1.25rem] text-[0.875rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[2rem] w-[2rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6px]"
              aria-hidden="true"
            >
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
            </svg>
            Local mod
          </button>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="mt-[1rem] block ml-auto rounded-[0.375rem] bg-transparent px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
        >
          Cancel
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
          Remove mod?
        </h2>
        <p className="mt-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">
          {managed
            ? `${name} and its files will be permanently deleted.`
            : `${name} will be removed from your library. Its files will remain in their current location.`}
        </p>
        <div className="mt-[1.25rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-[0.375rem] bg-[var(--wb-danger)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            Remove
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
            ? "New Collection"
            : mode === "rename"
              ? "Rename Collection"
              : "Delete Collection?"}
        </h2>
        {mode === "delete" ? (
          <p className="mt-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {target?.name} will be removed. Its mods will stay in your library.
          </p>
        ) : (
          <label className="mt-[0.75rem] block text-[0.75rem] text-[var(--wb-text-muted)]">
            Collection name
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
            Cancel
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
            {mode === "delete" ? "Delete Collection" : "Save"}
          </button>
        </div>
      </section>
    </div>
  );
}
