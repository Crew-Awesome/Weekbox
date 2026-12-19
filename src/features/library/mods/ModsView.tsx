import { useState } from "react";
import placeholderImg from "assets/img/placeholder.jpg";
import { playUiSound } from "core/audio/uiSound";
import type { CarouselCardItem } from "core/types/carousel";
import { CollectionCard } from "components/molecules/CollectionCard";
import { LibraryModCard } from "components/molecules/LibraryModCard";
import { ManageModDialog } from "components/organisms/ManageModDialog";

type LibraryTab = "Mods" | "Favorites" | "Collections";

const LIBRARY_ITEMS: CarouselCardItem[] = Array.from(
  { length: 8 },
  (_, index) => ({
    id: `library-item-${index + 1}`,
    title: "Title",
    author: "Anonymous",
    image: placeholderImg,
    engine: "Psych Engine",
    engineVersion: "0.7.3",
  }),
);

const TABS: LibraryTab[] = ["Mods", "Favorites", "Collections"];
const INITIAL_COLLECTIONS = ["Collection 1", "Collection 2", "Collection 3"];

export function ModsView() {
  const [activeTab, setActiveTab] = useState<LibraryTab>("Mods");
  const [openCollection, setOpenCollection] = useState<string | null>(null);
  const [mods, setMods] = useState(LIBRARY_ITEMS);
  const [collections, setCollections] = useState<string[]>(INITIAL_COLLECTIONS);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [collectionAssignments, setCollectionAssignments] = useState<
    Record<string, string[]>
  >({});
  const [detailsItem, setDetailsItem] = useState<CarouselCardItem | null>(null);
  const [manageItem, setManageItem] = useState<CarouselCardItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const collectionCards = collections.map((name, index) => ({
    id: `collection-${index + 1}`,
    title: name,
    author: `${collectionAssignments[name]?.length ?? 0} mods`,
    image: placeholderImg,
  }));
  const visibleItems = openCollection
    ? mods.filter((item) =>
        collectionAssignments[openCollection]?.includes(item.id),
      )
    : activeTab === "Collections"
      ? collectionCards
      : activeTab === "Favorites"
        ? mods.filter((item) => favorites.has(item.id))
        : mods;

  return (
    <section
      className="flex flex-col flex-1 w-full min-h-0 overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Library"
    >
      {openCollection ? (
        <div className="mb-[1.25rem] flex flex-none items-center gap-[0.75rem]">
          <button
            type="button"
            aria-label="Back to collections"
            className="inline-flex items-center gap-[0.5rem] rounded-[0.375rem] border-0 bg-transparent px-[0.5rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)] transition-colors duration-150 hover:text-[var(--wb-accent)]"
            onClick={() => setOpenCollection(null)}
          >
            <svg
              viewBox="0 0 16 16"
              className="h-4 w-4 fill-none stroke-current"
              aria-hidden="true"
            >
              <path d="m10 3-5 5 5 5" strokeWidth="1.5" />
            </svg>
          </button>
          <h1 className="text-[1.125rem] leading-none font-normal tracking-[0.04em] text-[var(--wb-text-topbar)]">
            {openCollection}
          </h1>
        </div>
      ) : (
        <div
          className="mb-[1.25rem] flex flex-none items-center gap-[0.5rem]"
          role="tablist"
          aria-label="Library sections"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab;
            return (
              <button
                key={tab}
                id={`library-tab-${tab.toLowerCase()}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="library-grid-panel"
                className={`relative px-[1rem] py-[0.75rem] border-0 border-b-2 -mb-px bg-transparent text-[0.9375rem] leading-none font-normal tracking-[0.04em] transition-colors duration-200 cursor-pointer ${
                  selected
                    ? "border-[var(--wb-accent)] text-[var(--wb-accent)]"
                    : "border-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
                }`}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            );
          })}
        </div>
      )}

      <div
        id="library-grid-panel"
        role="tabpanel"
        aria-labelledby={
          openCollection
            ? undefined
            : `library-tab-${activeTab.toLowerCase()}`
        }
        aria-label={openCollection ?? activeTab}
      >
        {visibleItems.length > 0 ? (
          <div className="mx-auto grid w-full max-w-[90rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {visibleItems.map((item) =>
              activeTab === "Collections" && !openCollection ? (
                <CollectionCard
                  key={item.id}
                  item={item}
                  onSelect={(collection) => setOpenCollection(collection.title)}
                />
              ) : (
                <LibraryModCard
                  key={item.id}
                  item={item}
                  favorite={favorites.has(item.id)}
                  collections={collections}
                  selectedCollections={collections.filter((name) =>
                    collectionAssignments[name]?.includes(item.id),
                  )}
                  onAddCollection={() => {
                    const nextName = `Collection ${collections.length + 1}`;
                    setCollections((current) => [...current, nextName]);
                    setCollectionAssignments((current) => ({
                      ...current,
                      [nextName]: [item.id],
                    }));
                    setNotice(`Created ${nextName}`);
                    window.setTimeout(() => setNotice(null), 1800);
                  }}
                  onToggleFavorite={() => {
                    setFavorites((current) => {
                      const next = new Set(current);
                      if (next.has(item.id)) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    });
                  }}
                  onToggleCollection={(collection) => {
                    const wasAssigned =
                      collectionAssignments[collection]?.includes(item.id) ??
                      false;
                    setCollectionAssignments((current) => {
                      const assigned = current[collection] ?? [];
                      const nextAssigned = wasAssigned
                        ? assigned.filter((id) => id !== item.id)
                        : [...assigned, item.id];
                      return { ...current, [collection]: nextAssigned };
                    });
                    setNotice(
                      wasAssigned
                        ? `Removed from ${collection}`
                        : `Added to ${collection}`,
                    );
                    window.setTimeout(() => setNotice(null), 1800);
                  }}
                  onUninstall={() => {
                    setMods((current) => current.filter((mod) => mod.id !== item.id));
                    setFavorites((current) => {
                      const next = new Set(current);
                      next.delete(item.id);
                      return next;
                    });
                    setCollectionAssignments((current) =>
                      Object.fromEntries(
                        Object.entries(current).map(([name, assigned]) => [
                          name,
                          assigned.filter((id) => id !== item.id),
                        ]),
                      ),
                    );
                  }}
                  onManage={() => {
                    playUiSound("open");
                    setManageItem(item);
                  }}
                  onSeeDetails={() => {
                    playUiSound("open");
                    setDetailsItem(item);
                  }}
                />
              ),
            )}
          </div>
        ) : (
          <p className="py-[2rem] text-center text-[0.9375rem] text-[var(--wb-text-muted)]">
            {openCollection
              ? "This collection is empty."
              : activeTab === "Favorites"
                ? "No favorites yet."
                : "No mods installed."}
          </p>
        )}
      </div>
      {notice && (
        <div
          className="fixed bottom-[1.5rem] left-1/2 z-[200] -translate-x-1/2 rounded-[0.5rem] bg-[var(--wb-bg-control)] px-[1rem] py-[0.75rem] text-[0.875rem] text-[var(--wb-text-topbar)] shadow-lg"
          role="status"
        >
          {notice}
        </div>
      )}
      {detailsItem && (
        <div
          className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-[1rem]"
          onClick={() => {
            playUiSound("close");
            setDetailsItem(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="library-details-title"
            className="w-full max-w-[32rem] overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={detailsItem.image}
              alt=""
              className="block aspect-video w-full object-cover"
            />
            <div className="flex items-start justify-between gap-[1rem] p-[1.25rem]">
              <div>
                <h2 id="library-details-title" className="text-[1.25rem]">
                  {detailsItem.title}
                </h2>
                <p className="mt-[0.375rem] text-[0.875rem] text-[var(--wb-text-muted)]">
                  by {detailsItem.author ?? "Unknown creator"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close details"
                className="rounded-[0.375rem] border-0 bg-transparent px-[0.5rem] py-[0.25rem] text-[1.25rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
                onClick={() => {
                  playUiSound("close");
                  setDetailsItem(null);
                }}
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
      )}
      {manageItem && (
        <ManageModDialog
          item={manageItem}
          onClose={() => {
            playUiSound("close");
            setManageItem(null);
          }}
          onSave={(updatedItem) => {
            playUiSound("close");
            setMods((current) =>
              current.map((mod) =>
                mod.id === updatedItem.id ? updatedItem : mod,
              ),
            );
            setManageItem(null);
          }}
        />
      )}
    </section>
  );
}
