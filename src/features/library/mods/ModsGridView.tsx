import { playUiSound } from "core/audio/uiSound";
import { useTranslation } from "react-i18next";
import type { CarouselCardItem } from "core/types/carousel";
import { LibraryModCard } from "components/molecules/LibraryModCard";
import { ImportModCard } from "features/library/mods/ModsActionCards";
import type {
  LibraryCollection,
  LibraryMod,
} from "core/native/library/libraryService";

export type ModsGridEmptyVariant = "mods" | "favorites" | "collection";

export type ModsGridActions = {
  onAddCollection: (modId: string) => void;
  onToggleFavorite: (modId: string) => void;
  onToggleCollection: (modId: string, collectionName: string) => void;
  onUninstall: (modId: string) => void;
  onManage: (item: CarouselCardItem) => void;
  onSeeDetails: (item: CarouselCardItem) => void;
  onLaunch: (item: CarouselCardItem) => void;
  onOpenFolder: (modId: string) => void;
  onLocate: (modId: string) => void;
};

export function ModsGridView({
  items,
  libraryMods,
  collections,
  showImportCard = false,
  emptyVariant,
  onImport,
  onOpenDiscover,
  onAddCollection,
  onToggleFavorite,
  onToggleCollection,
  onUninstall,
  onManage,
  onSeeDetails,
  onLaunch,
  onOpenFolder,
  onLocate,
}: {
  items: CarouselCardItem[];
  libraryMods: LibraryMod[];
  collections: LibraryCollection[];
  showImportCard?: boolean;
  emptyVariant: ModsGridEmptyVariant;
  onImport?: () => void;
  onOpenDiscover?: () => void;
} & ModsGridActions) {
  const { t } = useTranslation();
  if (items.length === 0) {
    if (emptyVariant === "mods") {
      return (
        <div className="flex flex-col items-center gap-[0.5rem] py-[3rem] text-center">
          <p className="text-[0.9375rem] text-[var(--wb-text-muted)]">
            {t("library.ui.noModsInstalled")}
          </p>
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            Go to{" "}
            {onOpenDiscover ? (
              <button
                type="button"
                onClick={onOpenDiscover}
                className="cursor-pointer border-0 bg-transparent p-0 text-[var(--wb-accent)] underline underline-offset-2 transition-opacity hover:opacity-85"
              >
                {t("library.ui.discover")}
              </button>
            ) : (
              t("library.ui.discover")
            )}{" "}
            {t("library.ui.moreModsOr")}{" "}
            <button
              type="button"
              onClick={() => {
                playUiSound("open");
                onImport?.();
              }}
              className="cursor-pointer border-0 bg-transparent p-0 text-[var(--wb-accent)] underline underline-offset-2 transition-opacity hover:opacity-85"
            >
              {t("library.ui.import")}
            </button>{" "}
            {t("library.ui.yourMods")}
          </p>
        </div>
      );
    }

    return (
      <p className="py-[2rem] text-center text-[0.9375rem] text-[var(--wb-text-muted)]">
        {emptyVariant === "collection"
          ? t("library.ui.emptyCollection")
          : t("library.ui.noFavorites")}
      </p>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-[90rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {showImportCard && onImport && <ImportModCard onClick={onImport} />}
      {items.map((item) => (
        <LibraryModCard
          key={item.id}
          item={item}
          requiresWine={
            libraryMods.find((mod) => mod.id === item.id)?.requiresWine ?? false
          }
          favorite={
            libraryMods.find((mod) => mod.id === item.id)?.favorite ?? false
          }
          collections={collections.map((collection) => collection.name)}
          selectedCollections={collections
            .filter((collection) => collection.modIds.includes(item.id))
            .map((collection) => collection.name)}
          onAddCollection={() => onAddCollection(item.id)}
          onToggleFavorite={() => onToggleFavorite(item.id)}
          onToggleCollection={(collection) =>
            onToggleCollection(item.id, collection)
          }
          onUninstall={() => onUninstall(item.id)}
          onManage={() => onManage(item)}
          onSeeDetails={() => onSeeDetails(item)}
          onLaunch={() => onLaunch(item)}
          onOpenFolder={() => onOpenFolder(item.id)}
          onLocate={() => onLocate(item.id)}
        />
      ))}
    </div>
  );
}
