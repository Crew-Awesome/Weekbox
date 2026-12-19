import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { createPortal } from "react-dom";
import type { CarouselCardItem } from "core/types/carousel";

interface ManageModDialogProps {
  item: CarouselCardItem;
  onClose: () => void;
  onSave: (item: CarouselCardItem) => void;
}

export function ManageModDialog({ item, onClose, onSave }: ManageModDialogProps) {
  const [draft, setDraft] = useState(item);
  const [engineOpen, setEngineOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<HTMLDivElement>(null);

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
  const engineOptions = [
    { engine: "Psych Engine", version: "0.7.3" },
    { engine: "Kade Engine", version: "1.8.1" },
    { engine: "Base game", version: "1.0.0" },
  ];
  const engineValue = `${draft.engine ?? "Psych Engine"} (${draft.engineVersion ?? "0.7.3"})`;
  const engineOptionsWithCurrent = engineOptions.some(
    ({ engine, version }) => `${engine} (${version})` === engineValue,
  )
    ? engineOptions
    : [
        {
          engine: draft.engine ?? "Psych Engine",
          version: draft.engineVersion ?? "0.7.3",
        },
        ...engineOptions,
      ];

  useEffect(() => {
    if (!engineOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        engineRef.current &&
        event.target instanceof Node &&
        !engineRef.current.contains(event.target)
      ) {
        setEngineOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEngineOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [engineOpen]);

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
                  setDraft((current) => ({ ...current, title: event.target.value }))
                }
                maxLength={80}
                required
              />
            </label>

            <div className="block py-[1rem]">
              <span className="block text-[0.9375rem]">Engine</span>
              <div ref={engineRef} className="relative mt-[0.375rem]">
                <button
                  type="button"
                  role="combobox"
                  aria-haspopup="listbox"
                  aria-expanded={engineOpen}
                  className="flex h-[2.5rem] w-full items-center justify-between rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.75rem] text-left text-[0.875rem] text-[var(--wb-text-topbar)] transition-colors hover:bg-[var(--wb-bg-control-hover)]"
                  onClick={() => setEngineOpen((open) => !open)}
                >
                  <span>{engineValue}</span>
                  <svg
                    viewBox="0 0 16 16"
                    className={`h-4 w-4 flex-none fill-none stroke-current text-[var(--wb-text-muted)] transition-transform duration-200 ${engineOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  >
                    <path d="m3 6 5 5 5-5" strokeWidth="1.5" />
                  </svg>
                </button>
                {engineOpen && (
                  <div
                    role="listbox"
                    aria-label="Engine and version"
                    className="absolute bottom-full left-0 z-20 mb-[0.375rem] flex max-h-[12rem] w-full flex-col gap-[0.125rem] overflow-y-auto rounded-[0.5rem] bg-[var(--wb-bg-titlebar)] p-[0.375rem] shadow-[0_0.5rem_1.5rem_rgba(0,0,0,0.4)]"
                  >
                    {engineOptionsWithCurrent.map(({ engine, version }) => {
                      const value = `${engine} (${version})`;
                      const selected = value === engineValue;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={`flex w-full items-center justify-between rounded-[0.375rem] border-0 px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] transition-colors duration-150 ${
                            selected
                              ? "bg-transparent text-[var(--wb-accent)]"
                              : "bg-transparent text-[var(--wb-text-dropdown)] hover:text-[var(--wb-accent)]"
                          }`}
                          onClick={() => {
                            setDraft((current) => ({
                              ...current,
                              engine,
                              engineVersion: version,
                            }));
                            setEngineOpen(false);
                          }}
                        >
                          <span>{value}</span>
                          {selected && (
                            <svg
                              viewBox="0 0 16 16"
                              className="h-4 w-4 flex-none fill-none stroke-current"
                              aria-hidden="true"
                            >
                              <path d="m3 8 3.25 3.25L13 4.5" strokeWidth="1.7" />
                            </svg>
                          )}
                        </button>
                      );
                    })}
                  </div>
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
