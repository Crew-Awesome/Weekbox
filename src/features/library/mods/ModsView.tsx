import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { open } from "@tauri-apps/plugin-dialog";
import placeholderImg from "assets/img/placeholder.webp";
import { playUiSound } from "core/audio/uiSound";
import type { CarouselCardItem } from "core/types/carousel";
import { useIsMobile } from "features/display/useIsMobile";
import { CollectionCard } from "components/molecules/CollectionCard";
import { UiIcon } from "components/atoms/UiIcon";
import { LibraryModCard } from "components/molecules/LibraryModCard";
import { ManageModDialog } from "components/organisms/ManageModDialog";
import {
  ImportModCard,
  NewCollectionCard,
} from "features/library/mods/ModsActionCards";
import { ModImportChoiceModal } from "features/library/mods/ModImportChoiceModal";
import {
  CollectionDialog,
  ModDetailsModal,
  ModImportDialog,
  ModImportSourceDialog,
  RemoveModDialog,
} from "features/library/mods/ModsDialogs";
import { GameBananaModPicker } from "features/library/mods/GameBananaModPicker";
import { engineIcon } from "features/library/engines/engineIcons";
import { enqueueDownload } from "core/native/downloads/downloadService";
import {
  getGameBananaModProfile,
  type GameBananaModProfile,
} from "core/native/gamebanana/modProfile";
import {
  inferEngineFamilyId,
  safeExternalUrl,
} from "features/browse/mod-details/modDetailsUtils";
import {
  getEngineInstances,
  type EngineInstance,
} from "core/native/engines/engineService";
import {
  createLibraryCollection,
  deleteLibraryCollection,
  getLibraryCollections,
  getLibraryMods,
  importLibraryModFolder,
  linkLibraryModGameBanana,
  launchLibraryMod,
  listenForLibraryChanges,
  openLibraryModFolder,
  renameLibraryCollection,
  renameLibraryMod,
  repairLibraryMod,
  setLibraryModEngine,
  setLibraryCollectionMod,
  setLibraryModArtwork,
  setLibraryModEngines,
  setLibraryModCreator,
  setLibraryModFavorite,
  stopLibraryMod,
  uninstallLibraryMod,
  type LibraryCollection,
  type LibraryMod,
} from "core/native/library/libraryService";

export type LibraryTab = "Mods" | "Favorites" | "Collections";

const TABS: LibraryTab[] = ["Mods", "Favorites", "Collections"];
function imageSource(path?: string) {
  if (!path) return placeholderImg;
  if (/^(https?:|asset:|data:)/i.test(path)) return path;
  try {
    return convertFileSrc(path);
  } catch {
    return path;
  }
}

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
  const [localActiveTab, setLocalActiveTab] = useState<LibraryTab>("Mods");
  const activeTab = controlledTab ?? localActiveTab;
  const setActiveTab = onTabChange ?? setLocalActiveTab;
  const [openCollection, setOpenCollection] = useState<string | null>(null);
  const [libraryMods, setLibraryMods] = useState<LibraryMod[]>([]);
  const [engines, setEngines] = useState<EngineInstance[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [collections, setCollections] = useState<LibraryCollection[]>([]);
  const [detailsItem, setDetailsItem] = useState<CarouselCardItem | null>(null);
  const [manageItem, setManageItem] = useState<CarouselCardItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importChoiceOpen, setImportChoiceOpen] = useState(false);
  const [importRequest, setImportRequest] = useState<{
    sourcePath: string;
    archive: boolean;
  } | null>(null);
  const [importName, setImportName] = useState("");
  const [copyImport, setCopyImport] = useState(true);
  const [importStep, setImportStep] = useState<"source" | "local" | "gamebanana">("source");
  const [linkTarget, setLinkTarget] = useState<LibraryMod | null>(null);
  const [removeRequest, setRemoveRequest] = useState<{
    id: string;
    name: string;
    managed: boolean;
  } | null>(null);
  const [collectionDialog, setCollectionDialog] = useState<
    "new" | "rename" | "delete" | null
  >(null);
  const [collectionTarget, setCollectionTarget] =
    useState<LibraryCollection | null>(null);
  const [collectionName, setCollectionName] = useState("");
  const creatorLookups = useRef(new Set<string>());
  const refresh = useCallback(async () => {
    try {
      const [nextMods, nextEngines, nextCollections] = await Promise.all([
        getLibraryMods(),
        getEngineInstances(),
        getLibraryCollections(),
      ]);
      setLibraryMods(nextMods);
      setEngines(nextEngines);
      setCollections(nextCollections);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }, []);
  useEffect(() => {
    let live = true;
    let unlisten: (() => void) | undefined;
    void listenForLibraryChanges(() => {
      void refresh();
    }).then((stop) => {
      if (live) unlisten = stop;
      else stop();
    });
    void refresh();
    return () => {
      live = false;
      unlisten?.();
    };
  }, [refresh]);
  useEffect(() => {
    let live = true;
    const missing = libraryMods.filter(
      (mod) =>
        (!mod.metadata.author || !mod.metadata.authorAvatar) &&
        /^\d+$/.test(mod.gamebananaId ?? "") &&
        !creatorLookups.current.has(mod.id),
    );
    void (async () => {
      for (let offset = 0; offset < missing.length; offset += 3) {
        if (!live) return;
        await Promise.all(
          missing.slice(offset, offset + 3).map(async (mod) => {
            creatorLookups.current.add(mod.id);
            try {
              const profile = await getGameBananaModProfile(
                Number(mod.gamebananaId),
              );
              if (live && profile.author)
                await setLibraryModCreator(
                  mod.id,
                  profile.author,
                  profile.authorAvatar,
                );
            } catch {
              creatorLookups.current.delete(mod.id);
            }
          }),
        );
      }
    })();
    return () => {
      live = false;
    };
  }, [libraryMods]);
  const mods = useMemo(
    () =>
      libraryMods.map((mod) => {
        const assigned = engines.filter((item) =>
          mod.engineInstanceIds.includes(item.id),
        );
        const engine = assigned.find((item) => !item.missing);
        const author =
          typeof mod.metadata.author === "string" && mod.metadata.author.trim()
            ? mod.metadata.author.trim()
            : undefined;
        const authorAvatar =
          typeof mod.metadata.authorAvatar === "string"
            ? mod.metadata.authorAvatar
            : undefined;
        return {
          id: mod.id,
          title: mod.name,
          author,
          authorAvatar,
          authorSubdued: true,
          image: imageSource(mod.artworkPath),
          engine:
            mod.kind === "standalone"
              ? "Executable"
              : (engine?.name ??
                (typeof mod.metadata.engineFamilyName === "string"
                  ? mod.metadata.engineFamilyName
                  : mod.engineFamilyId) ??
                "Engine required"),
          engineVersion: engine?.version ?? mod.version,
          engineInstanceId: engine?.id,
          engineInstanceIds: mod.engineInstanceIds,
          engineFamilyId: mod.engineFamilyId,
          engineFamilyName:
            typeof mod.metadata.engineFamilyName === "string"
              ? mod.metadata.engineFamilyName
              : undefined,
          running: mod.running,
          missing: mod.missing,
          url: mod.sourceUrl,
          subtitle: mod.missing ? "Installation missing" : undefined,
        } satisfies CarouselCardItem;
      }),
    [libraryMods, engines],
  );
  const collectionCards = collections.map((collection) => ({
    id: collection.id,
    title: collection.name,
    image: placeholderImg,
  }));
  const collectionArtwork = (collection: LibraryCollection) =>
    collection.modIds
      .map((id) => mods.find((item) => item.id === id)?.image)
      .filter((image): image is string => Boolean(image))
      .slice(0, 3);

  const saveCollectionDialog = async () => {
    try {
      if (collectionDialog === "new")
        await createLibraryCollection(collectionName);
      else if (collectionDialog === "rename" && collectionTarget)
        await renameLibraryCollection(collectionTarget.id, collectionName);
      else if (collectionDialog === "delete" && collectionTarget)
        await deleteLibraryCollection(collectionTarget.id);
      await refresh();
      playUiSound(collectionDialog === "delete" ? "trash" : "notification");
      if (
        openCollection === collectionTarget?.id &&
        collectionDialog === "delete"
      )
        setOpenCollection(null);
      setCollectionDialog(null);
      setCollectionTarget(null);
      setCollectionName("");
    } catch (reason) {
      setError(String(reason));
      playUiSound("error");
    }
  };
  const visibleItems = openCollection
    ? mods.filter((item) =>
        collections
          .find((collection) => collection.id === openCollection)
          ?.modIds.includes(item.id),
      )
    : activeTab === "Collections"
      ? collectionCards
      : activeTab === "Favorites"
        ? mods.filter(
            (item) => libraryMods.find((mod) => mod.id === item.id)?.favorite,
          )
        : mods;

  const perform = async (task: () => Promise<unknown>) => {
    try {
      await task();
      await refresh();
    } catch (reason) {
      setError(String(reason));
      playUiSound("error");
    }
  };

  const launch = (item: CarouselCardItem) => {
    const record = libraryMods.find((mod) => mod.id === item.id);
    if (!record) return;
    if (record.running) {
      void perform(() => stopLibraryMod(item.id));
      return;
    }
    if (record.kind === "standalone") {
      void perform(() => launchLibraryMod(item.id));
      return;
    }
    const compatible = engines.filter(
      (engine) =>
        !engine.missing &&
        (!record.engineFamilyId || engine.familyId === record.engineFamilyId),
    );
    const selected = compatible.find((engine) =>
      record.engineInstanceIds.includes(engine.id),
    );
    if (selected) {
      void perform(() => launchLibraryMod(item.id, selected.id));
      return;
    }
    if (compatible.length === 1) {
      void perform(async () => {
        await setLibraryModEngine(item.id, compatible[0].id);
        await launchLibraryMod(item.id, compatible[0].id);
      });
      return;
    }
    playUiSound("open");
    setManageItem(item);
  };

  const openPageDetails = (item: CarouselCardItem) => {
    const record = libraryMods.find((mod) => mod.id === item.id);
    const gameBananaId = Number(record?.gamebananaId);
    if (
      onSelectMod &&
      /^\d+$/.test(record?.gamebananaId ?? "") &&
      Number.isSafeInteger(gameBananaId) &&
      gameBananaId > 0
    ) {
      onSelectMod(gameBananaId);
      return;
    }
    const sourceUrl = safeExternalUrl(record?.sourceUrl ?? "");
    if (sourceUrl) {
      void openUrl(sourceUrl).catch((reason: unknown) =>
        setError(String(reason)),
      );
      return;
    }
    setDetailsItem(item);
  };

  const importFolder = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Choose a mod folder",
    });
    if (!selected || Array.isArray(selected)) return;
    setImportName(
      selected.split(/[\\/]/).filter(Boolean).pop() ?? "Imported mod",
    );
    setCopyImport(true);
    setImportRequest({ sourcePath: selected, archive: false });
    setImportStep("source");
  };

  const importArchive = async () => {
    const selected = await open({
      multiple: false,
      title: "Choose a mod archive",
      filters: [
        { name: "Mod archives", extensions: ["zip", "7z", "rar", "tar", "gz"] },
      ],
    });
    if (!selected || Array.isArray(selected)) return;
    const fileName = selected.split(/[\\/]/).pop() ?? "mod archive";
    setImportName(fileName.replace(/\.[^.]+$/, ""));
    setImportRequest({ sourcePath: selected, archive: true });
    setImportStep("source");
  };

  const submitImport = async () => {
    if (!importRequest || !importName.trim()) return;
    const request = importRequest;
    setImportRequest(null);
    setImportStep("source");
    if (request.archive) {
      const fileName = request.sourcePath.split(/[\\/]/).pop() ?? "mod archive";
      await perform(() =>
        enqueueDownload({
          kind: "mod",
          name: importName.trim(),
          url: "",
          localPath: request.sourcePath,
          fileName,
        }),
      );
    } else {
      const name = importName.trim();
      setNotice(copyImport ? `Copying "${name}"…` : `Importing "${name}"…`);
      void importLibraryModFolder({
        sourcePath: request.sourcePath,
        name,
        copyIntoLibrary: copyImport,
      })
        .then(async () => {
          await refresh();
          setNotice(`Imported "${name}"`);
          window.setTimeout(() => setNotice(null), 2200);
        })
        .catch((reason: unknown) => {
          setNotice(null);
          setError(String(reason));
        });
    }
  };

  const gameBananaMetadata = (profile: GameBananaModProfile) => ({
    source: "gamebanana",
    gamebananaId: String(profile.id),
    gamebananaType: "Mod",
    sourceUrl: `https://gamebanana.com/mods/${profile.id}`,
    engineFamilyId: inferEngineFamilyId(profile.category),
    engineFamilyName: profile.category,
    gamebananaCategoryId: profile.categoryId,
    creator: profile.author,
    creatorAvatar: profile.authorAvatar,
  });

  const importGameBananaMod = async (profile: GameBananaModProfile) => {
    if (!importRequest) return;
    const request = importRequest;
    const metadata = gameBananaMetadata(profile);
    setImportRequest(null);
    setImportStep("source");
    if (request.archive) {
      const fileName = request.sourcePath.split(/[\\/]/).pop() ?? "mod archive";
      await perform(() =>
        enqueueDownload({
          kind: "mod",
          name: profile.name,
          url: "",
          localPath: request.sourcePath,
          fileName,
          artwork: profile.cover,
          mod: metadata,
        }),
      );
    } else {
      await perform(() =>
        importLibraryModFolder({
          sourcePath: request.sourcePath,
          name: profile.name,
          artworkPath: profile.cover,
          copyIntoLibrary: copyImport,
          metadata,
        }),
      );
    }
  };

  const linkGameBananaMod = async (profile: GameBananaModProfile) => {
    if (!linkTarget) return;
    await linkLibraryModGameBanana(linkTarget.id, gameBananaMetadata(profile));
    await refresh();
    setLinkTarget(null);
  };

  const hasFavorites = useMemo(
    () => libraryMods.some((mod) => mod.favorite),
    [libraryMods],
  );
  const visibleTabs = useMemo(
    () => (hasFavorites ? TABS : TABS.filter((tab) => tab !== "Favorites")),
    [hasFavorites],
  );
  useEffect(() => {
    onHasFavoritesChange?.(hasFavorites);
  }, [hasFavorites, onHasFavoritesChange]);
  useEffect(() => {
    if (activeTab === "Favorites" && !hasFavorites) {
      setActiveTab("Mods");
    }
  }, [activeTab, hasFavorites, setActiveTab]);

  return (
    <section
      className="flex flex-col flex-1 w-full min-h-0 overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Library"
    >
      {openCollection ? (
        <div className="mx-auto mb-[1.25rem] flex w-full max-w-[90rem] flex-none items-center gap-[0.75rem]">
          <button
            type="button"
            aria-label="Back to collections"
            className="inline-flex items-center gap-[0.5rem] rounded-[0.375rem] border-0 bg-transparent px-[0.5rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)] transition-colors duration-150 hover:text-[var(--wb-accent)]"
            onClick={() => setOpenCollection(null)}
          >
            <UiIcon name="back" className="h-4 w-4" />
          </button>
          <h1 className="text-[1.125rem] leading-none font-normal tracking-[0.04em] text-[var(--wb-text-topbar)]">
            {collections.find((collection) => collection.id === openCollection)
              ?.name ?? "Collection"}
          </h1>
        </div>
      ) : !isMobile ? (
        <div
          className="mx-auto mb-[1.25rem] flex w-full max-w-[90rem] flex-none items-center gap-[0.5rem]"
          role="tablist"
          aria-label="Library sections"
        >
          {visibleTabs.map((tab) => {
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
                <span className="inline-flex items-center gap-[0.4rem]">
                  <UiIcon
                    name={tab.toLowerCase() as "mods" | "favorites" | "collections"}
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
          openCollection ? undefined : `library-tab-${activeTab.toLowerCase()}`
        }
        aria-label={openCollection ?? activeTab}
      >
        {activeTab === "Mods" && !openCollection ? (
          visibleItems.length > 0 ? (
            <div className="mx-auto grid w-full max-w-[90rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              <ImportModCard onClick={() => setImportChoiceOpen(true)} />
              {visibleItems.map((item) => (
                <LibraryModCard
                  key={item.id}
                  item={item}
                  favorite={
                    libraryMods.find((mod) => mod.id === item.id)?.favorite ??
                    false
                  }
                  collections={collections.map((collection) => collection.name)}
                  selectedCollections={collections
                    .filter((collection) => collection.modIds.includes(item.id))
                    .map((collection) => collection.name)}
                  onAddCollection={() => {
                    void (async () => {
                      try {
                        const next = await createLibraryCollection(
                          `Collection ${collections.length + 1}`,
                        );
                        await setLibraryCollectionMod(next.id, item.id, true);
                        await refresh();
                        setNotice(`Created ${next.name}`);
                        window.setTimeout(() => setNotice(null), 1800);
                      } catch (reason) {
                        setError(String(reason));
                      }
                    })();
                  }}
                  onToggleFavorite={() => {
                    const record = libraryMods.find(
                      (mod) => mod.id === item.id,
                    );
                    if (record) {
                      playUiSound(record.favorite ? "toggleOff" : "toggleOn");
                      void perform(() =>
                        setLibraryModFavorite(item.id, !record.favorite),
                      );
                    }
                  }}
                  onToggleCollection={(collection) => {
                    const record = collections.find(
                      (value) => value.name === collection,
                    );
                    if (record) {
                      playUiSound(
                        record.modIds.includes(item.id)
                          ? "toggleOff"
                          : "toggleOn",
                      );
                      void perform(() =>
                        setLibraryCollectionMod(
                          record.id,
                          item.id,
                          !record.modIds.includes(item.id),
                        ),
                      );
                    }
                  }}
                  onUninstall={() => {
                    const record = libraryMods.find(
                      (mod) => mod.id === item.id,
                    );
                    if (!record) return;
                    const ownership = record.metadata.ownership;
                    const managed = ownership === "managed";
                    setRemoveRequest({
                      id: item.id,
                      name: record.name,
                      managed,
                    });
                  }}
                  onManage={() => {
                    playUiSound("open");
                    setManageItem(item);
                  }}
                  onSeeDetails={() => {
                    playUiSound("open");
                    openPageDetails(item);
                  }}
                  onLaunch={() => launch(item)}
                  onOpenFolder={() => {
                    const record = libraryMods.find(
                      (mod) => mod.id === item.id,
                    );
                    if (record)
                      void openLibraryModFolder(record.id).catch(
                        (reason: unknown) => setError(String(reason)),
                      );
                  }}
                  onLocate={() =>
                    void (async () => {
                      const record = libraryMods.find(
                        (mod) => mod.id === item.id,
                      );
                      if (!record) return;
                      const path = await open({
                        directory: true,
                        multiple: false,
                        title: `Locate ${record.name}`,
                      });
                      if (path && typeof path === "string")
                        await perform(() => repairLibraryMod(item.id, path));
                    })()
                  }
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-[0.5rem] py-[3rem] text-center">
              <p className="text-[0.9375rem] text-[var(--wb-text-muted)]">
                No mods installed.
              </p>
              <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                Go to{" "}
                {onOpenDiscover ? (
                  <button
                    type="button"
                    onClick={onOpenDiscover}
                    className="cursor-pointer border-0 bg-transparent p-0 text-[var(--wb-accent)] underline underline-offset-2 transition-opacity hover:opacity-85"
                  >
                    Discover
                  </button>
                ) : (
                  "Discover"
                )}{" "}
                more mods or{" "}
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("open");
                    setImportChoiceOpen(true);
                  }}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[var(--wb-accent)] underline underline-offset-2 transition-opacity hover:opacity-85"
                >
                  import
                </button>{" "}
                your mods
              </p>
            </div>
          )
        ) : activeTab === "Collections" && !openCollection ? (
          visibleItems.length > 0 ? (
            <div className="mx-auto grid w-full max-w-[90rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              <NewCollectionCard
                onClick={() => {
                  setCollectionName("");
                  setCollectionTarget(null);
                  setCollectionDialog("new");
                }}
              />
              {visibleItems.map((item) => (
                <CollectionCard
                  key={item.id}
                  item={item}
                  artwork={collectionArtwork(
                    collections.find((value) => value.id === item.id)!,
                  )}
                  count={
                    collections.find((value) => value.id === item.id)?.modIds
                      .length ?? 0
                  }
                  onSelect={(collection) => setOpenCollection(collection.id)}
                  onRename={() => {
                    const target = collections.find(
                      (value) => value.id === item.id,
                    );
                    if (target) {
                      setCollectionTarget(target);
                      setCollectionName(target.name);
                      setCollectionDialog("rename");
                    }
                  }}
                  onManage={() => setOpenCollection(item.id)}
                  onDelete={() => {
                    const target = collections.find(
                      (value) => value.id === item.id,
                    );
                    if (target) {
                      setCollectionTarget(target);
                      setCollectionDialog("delete");
                    }
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-[0.5rem] py-[3rem] text-center">
              <p className="text-[0.9375rem] text-[var(--wb-text-muted)]">
                No collections yet.
              </p>
              <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                Create a{" "}
                <button
                  type="button"
                  onClick={() => {
                    setCollectionName("");
                    setCollectionTarget(null);
                    setCollectionDialog("new");
                  }}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[var(--wb-accent)] underline underline-offset-2 transition-opacity hover:opacity-85"
                >
                  collection
                </button>{" "}
                to organize your mods
              </p>
            </div>
          )
        ) : visibleItems.length > 0 ? (
          <div className="mx-auto grid w-full max-w-[90rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {visibleItems.map((item) => (
              <LibraryModCard
                key={item.id}
                item={item}
                favorite={
                  libraryMods.find((mod) => mod.id === item.id)?.favorite ??
                  false
                }
                collections={collections.map((collection) => collection.name)}
                selectedCollections={collections
                  .filter((collection) => collection.modIds.includes(item.id))
                  .map((collection) => collection.name)}
                onAddCollection={() => {
                  void (async () => {
                    try {
                      const next = await createLibraryCollection(
                        `Collection ${collections.length + 1}`,
                      );
                      await setLibraryCollectionMod(next.id, item.id, true);
                      await refresh();
                      setNotice(`Created ${next.name}`);
                      window.setTimeout(() => setNotice(null), 1800);
                    } catch (reason) {
                      setError(String(reason));
                    }
                  })();
                }}
                onToggleFavorite={() => {
                  const record = libraryMods.find((mod) => mod.id === item.id);
                  if (record) {
                    playUiSound(record.favorite ? "toggleOff" : "toggleOn");
                    void perform(() =>
                      setLibraryModFavorite(item.id, !record.favorite),
                    );
                  }
                }}
                onToggleCollection={(collection) => {
                  const record = collections.find(
                    (value) => value.name === collection,
                  );
                  if (record) {
                    playUiSound(
                      record.modIds.includes(item.id)
                        ? "toggleOff"
                        : "toggleOn",
                    );
                    void perform(() =>
                      setLibraryCollectionMod(
                        record.id,
                        item.id,
                        !record.modIds.includes(item.id),
                      ),
                    );
                  }
                }}
                onUninstall={() => {
                  const record = libraryMods.find((mod) => mod.id === item.id);
                  if (!record) return;
                  const ownership = record.metadata.ownership;
                  const managed = ownership === "managed";
                  setRemoveRequest({ id: item.id, name: record.name, managed });
                }}
                onManage={() => {
                  playUiSound("open");
                  setManageItem(item);
                }}
                onSeeDetails={() => {
                  playUiSound("open");
                  openPageDetails(item);
                }}
                onLaunch={() => launch(item)}
                onOpenFolder={() => {
                  const record = libraryMods.find((mod) => mod.id === item.id);
                  if (record)
                    void openLibraryModFolder(record.id).catch(
                      (reason: unknown) => setError(String(reason)),
                    );
                }}
                onLocate={() =>
                  void (async () => {
                    const record = libraryMods.find(
                      (mod) => mod.id === item.id,
                    );
                    if (!record) return;
                    const path = await open({
                      directory: true,
                      multiple: false,
                      title: `Locate ${record.name}`,
                    });
                    if (path && typeof path === "string")
                      await perform(() => repairLibraryMod(item.id, path));
                  })()
                }
              />
            ))}
          </div>
        ) : (
          <p className="py-[2rem] text-center text-[0.9375rem] text-[var(--wb-text-muted)]">
            {openCollection ? "This collection is empty." : "No favorites yet."}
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
      {error && (
        <p
          role="alert"
          className="mt-[0.5rem] text-center text-[0.75rem] text-[var(--wb-danger)]"
        >
          {error}
        </p>
      )}
      {detailsItem && (
        <ModDetailsModal
          item={detailsItem}
          onClose={() => {
            playUiSound("close");
            setDetailsItem(null);
          }}
        />
      )}
      {manageItem && (
        <ManageModDialog
          item={manageItem}
          isExecutable={
            libraryMods.find((mod) => mod.id === manageItem.id)?.kind ===
            "standalone"
          }
          gameBananaLinked={Boolean(
            libraryMods.find((mod) => mod.id === manageItem.id)?.gamebananaId,
          )}
          canLinkGameBanana={
            libraryMods.find((mod) => mod.id === manageItem.id)?.source ===
            "local"
          }
          engines={engines
            .filter((engine) => !engine.missing)
            .map((engine) => ({
              id: engine.id,
              name: engine.name,
              version: engine.version,
              familyId: engine.familyId,
              familyName: engine.familyName,
              iconUrl: engineIcon(engine.icon),
            }))}
          missingEngineNames={engines
            .filter(
              (engine) =>
                engine.missing &&
                libraryMods
                  .find((mod) => mod.id === manageItem.id)
                  ?.engineInstanceIds.includes(engine.id),
            )
            .map((engine) => engine.name)}
          onInstallCompatibleEngine={onOpenEngines}
          onLinkGameBanana={() => {
            const record = libraryMods.find((mod) => mod.id === manageItem.id);
            if (!record) return;
            setManageItem(null);
            setLinkTarget(record);
          }}
          onClose={() => {
            playUiSound("close");
            setManageItem(null);
          }}
          onSave={(updatedItem) => {
            void (async () => {
              const previous = libraryMods.find(
                (mod) => mod.id === updatedItem.id,
              );
              if (!previous) return;
              try {
                await renameLibraryMod(updatedItem.id, updatedItem.title);
                if (updatedItem.image !== imageSource(previous.artworkPath))
                  await setLibraryModArtwork(updatedItem.id, updatedItem.image);
                const nextEngineIds =
                  updatedItem.engineInstanceIds ??
                  (updatedItem.engineInstanceId
                    ? [updatedItem.engineInstanceId]
                    : []);
                if (previous.kind !== "standalone")
                  await setLibraryModEngines(updatedItem.id, nextEngineIds);
                await refresh();
                playUiSound("close");
                setManageItem(null);
              } catch (reason) {
                setError(String(reason));
              }
            })();
          }}
        />
      )}
      {importChoiceOpen && (
        <ModImportChoiceModal
          onImportFolder={() => void importFolder()}
          onImportArchive={() => void importArchive()}
          onClose={() => setImportChoiceOpen(false)}
        />
      )}
      {importRequest && (
        importStep === "source" ? (
          <ModImportSourceDialog
            fileName={importName}
            onGameBanana={() => setImportStep("gamebanana")}
            onLocal={() => setImportStep("local")}
            onCancel={() => setImportRequest(null)}
          />
        ) : importStep === "local" ? (
          <ModImportDialog
            archive={importRequest.archive}
            importName={importName}
            copyImport={copyImport}
            onNameChange={setImportName}
            onCopyChange={setCopyImport}
            onCancel={() => setImportRequest(null)}
            onSubmit={() => void submitImport()}
          />
        ) : (
          <GameBananaModPicker
            initialQuery={importName}
            onCancel={() => setImportRequest(null)}
            onBack={() => setImportStep("source")}
            onSelect={importGameBananaMod}
          />
        )
      )}
      {linkTarget && (
        <GameBananaModPicker
          initialQuery={linkTarget.name}
          actionLabel="Link mod"
          onCancel={() => setLinkTarget(null)}
          onSelect={linkGameBananaMod}
        />
      )}
      {removeRequest && (
        <RemoveModDialog
          name={removeRequest.name}
          managed={removeRequest.managed}
          onCancel={() => setRemoveRequest(null)}
          onConfirm={() => {
            const request = removeRequest;
            setRemoveRequest(null);
            playUiSound("trash");
            void perform(() =>
              uninstallLibraryMod(request.id, request.managed),
            );
          }}
        />
      )}
      {collectionDialog && (
        <CollectionDialog
          mode={collectionDialog}
          target={collectionTarget}
          name={collectionName}
          onNameChange={setCollectionName}
          onCancel={() => setCollectionDialog(null)}
          onConfirm={() => void saveCollectionDialog()}
        />
      )}
    </section>
  );
}
