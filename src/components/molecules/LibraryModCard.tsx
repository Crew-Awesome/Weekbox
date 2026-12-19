import { useEffect, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { MediaCard } from "components/atoms/MediaCard";

interface LibraryModCardProps {
  item: CarouselCardItem;
  favorite: boolean;
  collections: string[];
  selectedCollections: string[];
  onToggleFavorite: () => void;
  onToggleCollection: (collection: string) => void;
  onUninstall: () => void;
  onManage: () => void;
  onSeeDetails: () => void;
}

export function LibraryModCard({
  item,
  favorite,
  collections,
  selectedCollections,
  onToggleFavorite,
  onToggleCollection,
  onUninstall,
  onManage,
  onSeeDetails,
}: LibraryModCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [actionsPinned, setActionsPinned] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!cardRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
        setCollectionsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    setCollectionsOpen(false);
  };

  const menuItemClass =
    "flex w-full items-center justify-between rounded-[0.375rem] bg-transparent px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] leading-[1.125rem] text-[var(--wb-text-dropdown)] transition-colors duration-150 hover:text-[var(--wb-accent)] focus-visible:text-[var(--wb-accent)]";

  return (
    <div
      ref={cardRef}
      className={`group relative ${menuOpen ? "z-30" : ""}`}
    >
      <MediaCard
        item={item}
        layout="grid"
        onSelect={() => setActionsPinned((pinned) => !pinned)}
      />
      <button
        type="button"
        aria-label={`More options for ${item.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="absolute right-[0.5rem] top-[0.5rem] z-10 grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-[var(--wb-bg-titlebar)] text-[var(--wb-text-topbar)] opacity-100 transition-colors duration-200 hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)] focus-visible:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
        style={actionsPinned ? { opacity: 1 } : undefined}
        onClick={() => {
          setActionsPinned(true);
          setMenuOpen((open) => !open);
          setCollectionsOpen(false);
        }}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5 fill-current"
          aria-hidden="true"
        >
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label={`${item.title} options`}
          className="absolute right-0 top-[2.75rem] z-20 flex w-[12rem] flex-col gap-[0.125rem] rounded-[0.5rem] bg-[var(--wb-bg-titlebar)] p-[0.375rem] shadow-[0_0.5rem_1.5rem_rgba(0,0,0,0.45)]"
        >
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              onToggleFavorite();
              closeMenu();
            }}
          >
            {favorite ? "Remove from favorites" : "Add to favorites"}
          </button>
          <button
            type="button"
            role="menuitem"
            aria-expanded={collectionsOpen}
            className={menuItemClass}
            onClick={() => setCollectionsOpen((open) => !open)}
          >
            <span>Add to collection</span>
            <svg
              viewBox="0 0 16 16"
              className="h-4 w-4 fill-none stroke-current"
              aria-hidden="true"
            >
              <path d="m6 3 5 5-5 5" strokeWidth="1.5" />
            </svg>
          </button>
          {collectionsOpen && (
            <div className="flex flex-col gap-[0.125rem] pl-[0.625rem]">
              {collections.map((collection) => (
                <button
                  key={collection}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={selectedCollections.includes(collection)}
                  className={`${menuItemClass} text-[var(--wb-text-dropdown)]`}
                  onClick={() => {
                    onToggleCollection(collection);
                    closeMenu();
                  }}
                >
                  <span>{collection}</span>
                  {selectedCollections.includes(collection) && (
                    <svg
                      viewBox="0 0 16 16"
                      className="h-4 w-4 flex-none fill-none stroke-[var(--wb-accent)]"
                      aria-hidden="true"
                    >
                      <path d="m3 8 3.25 3.25L13 4.5" strokeWidth="1.7" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              onManage();
              closeMenu();
            }}
          >
            Manage
          </button>
          <button
            type="button"
            role="menuitem"
            className={`${menuItemClass} text-[var(--wb-danger)] hover:text-[var(--wb-danger)]`}
            onClick={() => {
              onUninstall();
              closeMenu();
            }}
          >
            Uninstall
          </button>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              onSeeDetails();
              closeMenu();
            }}
          >
            See page details
          </button>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={closeMenu}
          >
            Launch
          </button>
        </div>
      )}
    </div>
  );
}
