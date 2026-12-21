import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { createPortal } from "react-dom";
import type { CarouselCardItem } from "core/types/carousel";

interface ManageModDialogProps {
  item: CarouselCardItem;
  engines: { id: string; name: string; version: string; familyId: string }[];
  missingEngineNames?: string[];
  onInstallCompatibleEngine?: () => void;
  onClose: () => void;
  onSave: (item: CarouselCardItem) => void;
}

export function ManageModDialog({
  item,
  engines,
  missingEngineNames = [],
  onInstallCompatibleEngine,
  onClose,
  onSave,
}: ManageModDialogProps) {
  const [draft, setDraft] = useState({
    ...item,
    engineInstanceIds:
      item.engineInstanceIds ??
      (item.engineInstanceId ? [item.engineInstanceId] : []),
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleThumbnailChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDraft((current) => ({ ...current, image: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(draft);
  };

  const fieldClass =
    "mt-[0.375rem] h-[2.5rem] w-full rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.75rem] text-[0.875rem] text-[var(--wb-text-topbar)] outline-none transition-colors focus:bg-[var(--wb-bg-control-hover)] focus:outline-none focus:ring-0";
  const compatibleEngines = engines.filter(
    (engine) =>
      !draft.engineFamilyId || engine.familyId === draft.engineFamilyId,
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[999] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Manage mod settings"
        className="flex max-h-[88vh] w-full max-w-[38rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
          <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 overflow-y-auto px-[1.25rem]">
            <div className="py-[1rem]">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleThumbnailChange}
              />
              <button
                type="button"
                aria-label="Change thumbnail"
                className="group relative block aspect-video w-full overflow-hidden rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)]"
                onClick={() => fileInputRef.current?.click()}
              >
                <img
                  src={draft.image}
                  alt=""
                  className="block h-full w-full object-cover"
                />
                <span className="absolute inset-0 grid place-items-center bg-black/0 text-[0.875rem] text-white opacity-0 transition-all duration-200 group-hover:bg-black/55 group-hover:opacity-100">
                  Change thumbnail
                </span>
              </button>
            </div>

            <label className="block py-[1rem]">
              <span className="block text-[0.9375rem]">Mod name</span>
              <input
                className={fieldClass}
                value={draft.title}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                maxLength={80}
                required
              />
            </label>

            <div className="block py-[1rem]">
              <span className="block text-[0.9375rem]">Engine instances</span>
              {draft.engineFamilyId && (
                <p className="mt-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                  Requires {draft.engineFamilyName ?? draft.engineFamilyId}
                </p>
              )}
              {!!missingEngineNames.length && (
                <div className="mt-[0.375rem] rounded-[0.375rem] bg-[var(--wb-bg-surface-active)] px-[0.625rem] py-[0.5rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                  <p>
                    Missing assigned engine
                    {missingEngineNames.length > 1 ? "s" : ""}:{" "}
                    {missingEngineNames.join(", ")}
                  </p>
                  {onInstallCompatibleEngine && (
                    <button
                      type="button"
                      onClick={onInstallCompatibleEngine}
                      className="mt-[0.25rem] text-[var(--wb-accent)]"
                    >
                      Install a compatible engine
                    </button>
                  )}
                </div>
              )}
              <div className="mt-[0.5rem] flex flex-col gap-[0.25rem]">
                <label
                  className={`flex items-center gap-[0.5rem] rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-[0.8125rem] ${draft.engineInstanceIds.length === 0 ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]"}`}
                >
                  <input
                    type="checkbox"
                    checked={draft.engineInstanceIds.length === 0}
                    onChange={() =>
                      setDraft((current) => ({
                        ...current,
                        engineInstanceIds: [],
                        engineInstanceId: undefined,
                        engine: undefined,
                        engineVersion: undefined,
                      }))
                    }
                  />
                  Unassigned
                </label>
                {compatibleEngines.map((engine) => {
                  const selected = draft.engineInstanceIds.includes(engine.id);
                  return (
                    <label
                      key={engine.id}
                      className={`flex items-center gap-[0.5rem] rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-[0.8125rem] ${selected ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]"}`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          setDraft((current) => {
                            const next = selected
                              ? current.engineInstanceIds.filter(
                                  (id) => id !== engine.id,
                                )
                              : [...current.engineInstanceIds, engine.id];
                            return {
                              ...current,
                              engineInstanceIds: next,
                              engineInstanceId: next[0],
                              engine: engine.name,
                              engineVersion: engine.version,
                            };
                          })
                        }
                      />
                      <span>
                        {engine.name} {engine.version}
                      </span>
                    </label>
                  );
                })}
                {compatibleEngines.length === 0 &&
                  !missingEngineNames.length && (
                    <p className="px-[0.625rem] py-[0.5rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                      No compatible installed engine instances are available.
                    </p>
                  )}
                {compatibleEngines.length === 0 &&
                  onInstallCompatibleEngine && (
                    <button
                      type="button"
                      onClick={onInstallCompatibleEngine}
                      className="self-start px-[0.625rem] text-[0.75rem] text-[var(--wb-accent)]"
                    >
                      Install a compatible engine
                    </button>
                  )}
              </div>
            </div>
          </div>

          <footer className="flex flex-none justify-end gap-[0.5rem] px-[1.25rem] py-[0.875rem]">
            <button
              type="button"
              className="rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5625rem] text-[0.8125rem] text-[var(--wb-text-dropdown)] transition-colors hover:bg-[var(--wb-bg-control-hover)]"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[0.875rem] py-[0.5625rem] text-[0.8125rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85"
            >
              Save changes
            </button>
          </footer>
        </form>
      </section>
    </div>,
    document.body,
  );
}
