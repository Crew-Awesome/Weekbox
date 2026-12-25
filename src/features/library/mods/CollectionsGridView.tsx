import placeholderImg from "assets/img/placeholder.webp";
import type { CarouselCardItem } from "core/types/carousel";
import { useTranslation } from "react-i18next";
import { UiIcon } from "components/atoms/UiIcon";
import { CollectionCard } from "components/molecules/CollectionCard";
import { NewCollectionCard } from "features/library/mods/ModsActionCards";
import {
  ModsGridView,
  type ModsGridActions,
} from "features/library/mods/ModsGridView";
import type {
  LibraryCollection,
  LibraryMod,
} from "core/native/library/libraryService";

export function CollectionHeader({
  name,
  onBack,
}: {
  name: string;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto mb-[1.25rem] flex w-full max-w-[90rem] flex-none items-center gap-[0.75rem]">
      <button
        type="button"
        aria-label={t("nav.backToCollections")}
        className="inline-flex items-center gap-[0.5rem] rounded-[0.375rem] border-0 bg-transparent px-[0.5rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)] transition-colors duration-150 hover:text-[var(--wb-accent)]"
        onClick={onBack}
      >
        <UiIcon name="back" className="h-4 w-4" />
      </button>
      <h1 className="text-[1.125rem] leading-none font-normal tracking-[0.04em] text-[var(--wb-text-topbar)]">
        {name}
      </h1>
    </div>
  );
}

export function CollectionsGridView({
  openCollection,
  collections,
  mods,
  openCollectionItems,
  libraryMods,
  onOpenCollection,
  onNewCollection,
  onRenameCollection,
  onDeleteCollection,
  modActions,
}: {
  openCollection: string | null;
  collections: LibraryCollection[];
  mods: CarouselCardItem[];
  openCollectionItems: CarouselCardItem[];
  libraryMods: LibraryMod[];
  onOpenCollection: (collectionId: string) => void;
  onNewCollection: () => void;
  onRenameCollection: (collection: LibraryCollection) => void;
  onDeleteCollection: (collection: LibraryCollection) => void;
  modActions: ModsGridActions;
}) {
  const { t } = useTranslation();
  if (openCollection) {
    return (
      <ModsGridView
        items={openCollectionItems}
        libraryMods={libraryMods}
        collections={collections}
        emptyVariant="collection"
        {...modActions}
      />
    );
  }

  if (collections.length === 0) {
    return (
      <div className="flex flex-col items-center gap-[0.5rem] py-[3rem] text-center">
        <p className="text-[0.9375rem] text-[var(--wb-text-muted)]">
          {t("library.ui.noCollections")}
        </p>
        <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
          {t("library.ui.createCollectionLead")}
          <button
            type="button"
            onClick={onNewCollection}
            className="cursor-pointer border-0 bg-transparent p-0 text-[var(--wb-accent)] underline underline-offset-2 transition-opacity hover:opacity-85"
          >
            {t("library.ui.newCollection")}
          </button>{" "}
          {t("library.ui.createCollectionTail")}
        </p>
      </div>
    );
  }

  const collectionArtwork = (collection: LibraryCollection) =>
    collection.modIds
      .map((id) => mods.find((item) => item.id === id)?.image)
      .filter((image): image is string => Boolean(image))
      .slice(0, 3);

  return (
    <div className="mx-auto grid w-full max-w-[90rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      <NewCollectionCard onClick={onNewCollection} />
      {collections.map((collection) => (
        <CollectionCard
          key={collection.id}
          item={{
            id: collection.id,
            title: collection.name,
            image: placeholderImg,
          }}
          artwork={collectionArtwork(collection)}
          count={collection.modIds.length}
          onSelect={(selected) => onOpenCollection(selected.id)}
          onRename={() => onRenameCollection(collection)}
          onManage={() => onOpenCollection(collection.id)}
          onDelete={() => onDeleteCollection(collection)}
        />
      ))}
    </div>
  );
}
