import { useEffect, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";
import { UiIcon } from "components/atoms/UiIcon";

interface CollectionCardProps {
  item: CarouselCardItem;
  artwork: string[];
  count: number;
  onSelect: (item: CarouselCardItem) => void;
  onRename: () => void;
  onManage: () => void;
  onDelete: () => void;
}

export function CollectionCard({
  item,
  artwork,
  count,
  onSelect,
  onRename,
  onManage,
  onDelete,
}: CollectionCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({
    open: menuOpen,
    anchorRef,
    menuRef,
    align: "end",
  });
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!cardRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);
  const countLabel = `${count} ${count === 1 ? "mod" : "mods"}`;
  return (
    <div
      ref={cardRef}
      className={`group relative pt-[1rem] ${menuOpen ? "z-30" : ""}`}
    >
      <div
        className="absolute top-0 left-1/2 z-0 aspect-video w-[92%] -translate-x-1/2 rounded-[0.5rem] bg-[var(--wb-bg-surface-hover)]"
        aria-hidden="true"
      />
      <button
        ref={anchorRef}
        type="button"
        onClick={() => onSelect(item)}
        className="relative z-10 block aspect-video w-full overflow-hidden rounded-[0.5rem] border-0 bg-[var(--wb-bg-surface)] p-0 text-left"
      >
        {artwork.length === 1 ? (
          <img src={artwork[0]} alt="" className="h-full w-full object-cover" />
        ) : artwork.length > 1 ? (
          <div
            className={`grid h-full w-full ${artwork.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}
          >
            {artwork.slice(0, 3).map((src, index) => (
              <img
                key={`${src}-${index}`}
                src={src}
                alt=""
                className="h-full w-full object-cover"
              />
            ))}
          </div>
        ) : (
          <img src={item.image} alt="" className="h-full w-full object-cover" />
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[48%] bg-gradient-to-t from-[var(--wb-bg-titlebar)]/95 via-[var(--wb-bg-titlebar)]/40 to-transparent" />
        <span className="absolute bottom-[0.625rem] left-[0.875rem] right-[3rem] flex flex-col gap-[0.2rem] text-[var(--wb-text-topbar)]">
          <span className="truncate text-[clamp(1rem,1.8vw,1.375rem)] uppercase leading-[1.1] tracking-[0.04em]">
            {item.title}
          </span>
          <span className="text-[0.75rem] text-[var(--wb-text-dropdown)]">
            {countLabel}
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Options for ${item.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className={`absolute right-[0.625rem] bottom-[0.625rem] z-20 grid h-[2rem] w-[2rem] place-items-center rounded-[0.25rem] border-0 bg-transparent text-[var(--wb-text-topbar)] transition-opacity hover:text-[var(--wb-accent)] ${menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5 fill-current"
          aria-hidden="true"
        >
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {menuOpen && (
        <div
          role="menu"
          ref={menuRef}
          style={menuStyle}
          className="z-30 flex w-[11rem] flex-col overflow-y-auto rounded-[0.5rem] bg-[var(--wb-bg-titlebar)] p-[0.375rem]"
        >
          {[
            ["Rename", onRename],
            ["Manage Mods", onManage],
            ["Delete Collection", onDelete],
          ].map(([label, action]) => (
            <button
              key={label as string}
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                (action as () => void)();
              }}
              className={`rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] hover:bg-[var(--wb-bg-control)] ${label === "Delete Collection" ? "text-[var(--wb-danger)]" : "text-[var(--wb-text-dropdown)] hover:text-[var(--wb-accent)]"}`}
            >
              <span className="flex items-center gap-[0.5rem]">
                {label === "Manage Mods" && (
                  <UiIcon name="mods" className="h-[1.125rem] w-[1.125rem]" />
                )}
                {label as string}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
