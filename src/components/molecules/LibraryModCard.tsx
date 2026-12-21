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
  onAddCollection: () => void;
  onUninstall: () => void;
  onManage: () => void;
  onSeeDetails: () => void;
  onLaunch?: () => void;
  onOpenFolder?: () => void;
  onLocate?: () => void;
}

export function LibraryModCard({
  item,
  favorite,
  collections,
  selectedCollections,
  onToggleFavorite,
  onToggleCollection,
  onAddCollection,
  onUninstall,
  onManage,
  onSeeDetails,
  onLaunch,
  onOpenFolder,
  onLocate,
}: LibraryModCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!cardRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
        setCollectionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setCollectionsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    setCollectionsOpen(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const menuItemClass =
    "flex w-full items-center justify-between rounded-[0.375rem] bg-transparent px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] leading-[1.125rem] text-[var(--wb-text-dropdown)] transition-colors duration-150 hover:text-[var(--wb-accent)] focus-visible:text-[var(--wb-accent)]";

  return (
    <div
      ref={cardRef}
      className={`group relative w-full ${menuOpen ? "z-30" : ""}`}
      onFocusCapture={(event) => {
        setKeyboardFocused(
          (event.target as HTMLElement).matches(":focus-visible"),
        );
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setKeyboardFocused(false);
        }
      }}
      onMouseLeave={() => {
        setMenuOpen(false);
        setCollectionsOpen(false);
      }}
    >
      <div className="relative isolate aspect-video w-full overflow-hidden rounded-[0.5rem]">
        <MediaCard
          item={item}
          layout="grid"
          fill
          ariaLabel={`${item.running ? "Stop" : "Play"} ${item.title}`}
          ariaPressed={item.running ?? false}
          disabled={!item.running && item.missing}
          onSelect={() => onLaunch?.()}
        />
        <div
          className={`pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[0.5rem] bg-black/25 shadow-none drop-shadow-none transition-opacity duration-200 ${item.running || keyboardFocused ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
          aria-hidden="true"
        />
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 z-20 grid h-[3rem] w-[3rem] -translate-x-1/2 -translate-y-1/2 place-items-center transition-opacity duration-200 ${item.running ? "text-[var(--wb-accent)] opacity-100" : keyboardFocused ? "text-white opacity-100" : "text-white opacity-0 group-hover:opacity-100"}`}
          aria-hidden="true"
        >
          {item.running ? (
            <svg
              viewBox="0 0 24 24"
              className="h-[1.125rem] w-[1.125rem] fill-current"
              aria-hidden="true"
            >
              <rect x="4" y="4" width="16" height="16" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              className="h-[1.5rem] w-[1.5rem] fill-current"
              aria-hidden="true"
            >
              <path d="M6 3.8a1 1 0 0 1 1.52-.85l13 8.2a1 1 0 0 1 0 1.7l-13 8.2A1 1 0 0 1 6 20.2z" />
            </svg>
          )}
        </div>
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[0.5rem]">
          <button
            type="button"
            aria-label={`More options for ${item.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            data-open={menuOpen || undefined}
            className="wb-library-card-more pointer-events-auto absolute right-[0.625rem] bottom-[0.625rem] grid h-[2rem] w-[2rem] place-items-center border-0 bg-transparent text-[var(--wb-text-topbar)] hover:text-[var(--wb-accent)] cursor-pointer"
            onClick={() => {
              setMenuOpen((open) => !open);
              setCollectionsOpen(false);
            }}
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
        </div>
      </div>

      {menuOpen && (
        <div
          role="menu"
          aria-label={`${item.title} options`}
          className="absolute right-[0.625rem] bottom-[2.75rem] z-20 flex w-[12rem] flex-col gap-[0.125rem] rounded-[0.5rem] bg-[var(--wb-bg-titlebar)] p-[0.375rem]"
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
          <div
            className="relative"
            onMouseEnter={() => setCollectionsOpen(true)}
            onMouseLeave={() => setCollectionsOpen(false)}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={collectionsOpen}
              className={`${menuItemClass} ${
                collectionsOpen
                  ? "bg-[var(--wb-bg-surface)] text-[var(--wb-accent)]"
                  : ""
              }`}
              onClick={() => setCollectionsOpen((open) => !open)}
            >
              <span>Add to collection</span>
              <svg
                viewBox="0 0 16 16"
                className="h-4 w-4 fill-none stroke-current"
                aria-hidden="true"
              >
                <path d="m10 3-5 5 5 5" strokeWidth="1.5" />
              </svg>
            </button>
            {collectionsOpen && (
              <div
                role="menu"
                aria-label="Collections"
                className="sm:absolute sm:right-full sm:top-[-0.375rem] z-30 flex w-full sm:w-[11.5rem] flex-col gap-[0.125rem] rounded-l-[0.5rem] rounded-br-[0.5rem] rounded-tr-none bg-[var(--wb-bg-titlebar)] p-[0.375rem]"
              >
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
                <button
                  type="button"
                  role="menuitem"
                  className={`${menuItemClass} text-[var(--wb-accent)]`}
                  onClick={() => {
                    onAddCollection();
                  }}
                >
                  <span>Add collection +</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              onOpenFolder?.();
              closeMenu();
            }}
          >
            Open folder
          </button>
          {item.missing && (
            <button
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={() => {
                onLocate?.();
                closeMenu();
              }}
            >
              Locate installation
            </button>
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
            onClick={() => {
              onLaunch?.();
              closeMenu();
            }}
          >
            {item.running ? "Stop" : "Launch"}
          </button>
        </div>
      )}
    </div>
  );
}
