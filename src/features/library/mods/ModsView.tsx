import { playUiSound } from "core/audio/uiSound";
import { useIsMobile } from "features/display/useIsMobile";
import { UiIcon } from "components/atoms/UiIcon";
import { ManageModDialog } from "components/organisms/ManageModDialog";
import { ModImportChoiceModal } from "features/library/mods/ModImportChoiceModal";
import {
  CollectionDialog,
  ModDetailsModal,
  ModImportDialog,
  ModImportSourceDialog,
  RemoveModDialog,
} from "features/library/mods/ModsDialogs";
import { GameBananaModPicker } from "features/library/mods/GameBananaModPicker";
import {
  CollectionHeader,
  CollectionsGridView,
} from "features/library/mods/CollectionsGridView";
import { ModsGridView } from "features/library/mods/ModsGridView";
import {
  useModsLibrary,
  type LibraryTab,
} from "features/library/mods/useModsLibrary";
import { engineIcon } from "features/library/engines/engineIcons";

export type { LibraryTab };

export function ModsView({
  activeTab: controlledTab,
  onTabChange,
  onHasFavoritesChange,
  onOpenEngines,
  onOpenDiscover,
  onSelectMod,
}: {
  activeTab?: LibraryTab;
  onTabChange?: (tab: LibraryTab) => void;
  onHasFavoritesChange?: (hasFavorites: boolean) => void;
  onOpenEngines?: () => void;
  onOpenDiscover?: () => void;
  onSelectMod?: (modId: number) => void;
}) {
  const isMobile = useIsMobile();
  const lib = useModsLibrary({
    activeTab: controlledTab,
    onTabChange,
    onHasFavoritesChange,
    onSelectMod,
  });

  const modActions = {
    onAddCollection: lib.addModToNewCollection,
    onToggleFavorite: lib.toggleFavorite,
    onToggleCollection: lib.toggleModCollection,
    onUninstall: lib.requestRemoveMod,
    onManage: lib.manageMod,
    onSeeDetails: lib.seeModDetails,
    onLaunch: lib.launch,
    onOpenFolder: lib.openModFolder,
    onLocate: lib.locateMod,
  };

  const managedRecord = lib.manageItem
    ? lib.libraryMods.find((mod) => mod.id === lib.manageItem?.id)
    : undefined;

  return (
    <section
      className="flex flex-col flex-1 w-full min-h-0 overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Library"
    >
      {lib.openCollection ? (
        <CollectionHeader
          name={
            lib.collections.find(
              (collection) => collection.id === lib.openCollection,
            )?.name ?? "Collection"
          }
          onBack={() => lib.setOpenCollection(null)}
        />
      ) : !isMobile ? (
        <div
          className="mx-auto mb-[1.25rem] flex w-full max-w-[90rem] flex-none items-center gap-[0.5rem]"
          role="tablist"
          aria-label="Library sections"
        >
          {lib.visibleTabs.map((tab) => {
            const selected = lib.activeTab === tab;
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
                onClick={() => lib.setActiveTab(tab)}
              >
                <span className="inline-flex items-center gap-[0.4rem]">
                  <UiIcon
                    name={
                      tab.toLowerCase() as "mods" | "favorites" | "collections"
                    }
                    className="h-[1rem] w-[1rem]"
                  />
                  {tab}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        id="library-grid-panel"
        role="tabpanel"
        aria-labelledby={
          lib.openCollection
            ? undefined
            : `library-tab-${lib.activeTab.toLowerCase()}`
        }
        aria-label={lib.openCollection ?? lib.activeTab}
      >
        {lib.openCollection || lib.activeTab === "Collections" ? (
          <CollectionsGridView
            openCollection={lib.openCollection}
            collections={lib.collections}
            mods={lib.mods}
            openCollectionItems={lib.visibleModItems}
            libraryMods={lib.libraryMods}
            onOpenCollection={lib.setOpenCollection}
            onNewCollection={lib.openNewCollectionDialog}
            onRenameCollection={lib.openRenameCollectionDialog}
            onDeleteCollection={lib.openDeleteCollectionDialog}
            modActions={modActions}
          />
        ) : (
          <ModsGridView
            items={lib.visibleModItems}
            libraryMods={lib.libraryMods}
            collections={lib.collections}
            showImportCard={lib.activeTab === "Mods"}
            emptyVariant={lib.activeTab === "Mods" ? "mods" : "favorites"}
            onImport={() => lib.setImportChoiceOpen(true)}
            onOpenDiscover={onOpenDiscover}
            {...modActions}
          />
        )}
      </div>

      {lib.notice && (
        <div
          className="fixed bottom-[1.5rem] left-1/2 z-[200] -translate-x-1/2 rounded-[0.5rem] bg-[var(--wb-bg-control)] px-[1rem] py-[0.75rem] text-[0.875rem] text-[var(--wb-text-topbar)] shadow-lg"
          role="status"
        >
          {lib.notice}
        </div>
      )}
      {lib.error && (
        <p
          role="alert"
          className="mt-[0.5rem] text-center text-[0.75rem] text-[var(--wb-danger)]"
        >
          {lib.error}
        </p>
      )}
      {lib.detailsItem && (
        <ModDetailsModal
          item={lib.detailsItem}
          onClose={() => {
            playUiSound("close");
            lib.setDetailsItem(null);
          }}
        />
      )}
      {lib.manageItem && (
        <ManageModDialog
          item={lib.manageItem}
          isExecutable={managedRecord?.kind === "standalone"}
          gameBananaLinked={Boolean(managedRecord?.gamebananaId)}
          canLinkGameBanana={managedRecord?.source === "local"}
          engines={lib.engines
            .filter((engine) => !engine.missing)
            .map((engine) => ({
              id: engine.id,
              name: engine.name,
              version: engine.version,
              familyId: engine.familyId,
              familyName: engine.familyName,
              iconUrl: engineIcon(engine.icon),
            }))}
          missingEngineNames={lib.engines
            .filter(
              (engine) =>
                engine.missing &&
                managedRecord?.engineInstanceIds.includes(engine.id),
            )
            .map((engine) => engine.name)}
          onInstallCompatibleEngine={onOpenEngines}
          onLinkGameBanana={() => {
            if (!managedRecord) return;
            lib.setManageItem(null);
            lib.setLinkTarget(managedRecord);
          }}
          onClose={() => {
            playUiSound("close");
            lib.setManageItem(null);
          }}
          onSave={lib.saveManagedMod}
        />
      )}
      {lib.importChoiceOpen && (
        <ModImportChoiceModal
          onImportFolder={() => void lib.importFolder()}
          onImportArchive={() => void lib.importArchive()}
          onClose={() => lib.setImportChoiceOpen(false)}
        />
      )}
      {lib.importRequest &&
        (lib.importStep === "source" ? (
          <ModImportSourceDialog
            fileName={lib.importName}
            onGameBanana={() => lib.setImportStep("gamebanana")}
            onLocal={() => lib.setImportStep("local")}
            onCancel={() => lib.setImportRequest(null)}
          />
        ) : lib.importStep === "local" ? (
          <ModImportDialog
            archive={lib.importRequest.archive}
            importName={lib.importName}
            copyImport={lib.copyImport}
            onNameChange={lib.setImportName}
            onCopyChange={lib.setCopyImport}
            onCancel={() => lib.setImportRequest(null)}
            onSubmit={() => void lib.submitImport()}
          />
        ) : (
          <GameBananaModPicker
            initialQuery={lib.importName}
            onCancel={() => lib.setImportRequest(null)}
            onBack={() => lib.setImportStep("source")}
            onSelect={lib.importGameBananaMod}
          />
        ))}
      {lib.linkTarget && (
        <GameBananaModPicker
          initialQuery={lib.linkTarget.name}
          actionLabel="Link mod"
          onCancel={() => lib.setLinkTarget(null)}
          onSelect={lib.linkGameBananaMod}
        />
      )}
      {lib.removeRequest && (
        <RemoveModDialog
          name={lib.removeRequest.name}
          managed={lib.removeRequest.managed}
          onCancel={() => lib.setRemoveRequest(null)}
          onConfirm={lib.confirmRemoveMod}
        />
      )}
      {lib.collectionDialog && (
        <CollectionDialog
          mode={lib.collectionDialog}
          target={lib.collectionTarget}
          name={lib.collectionName}
          onNameChange={lib.setCollectionName}
          onCancel={() => lib.setCollectionDialog(null)}
          onConfirm={() => void lib.saveCollectionDialog()}
        />
      )}
    </section>
  );
}
