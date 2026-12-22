import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { open } from "@tauri-apps/plugin-dialog";
import placeholderImg from "assets/img/placeholder.webp";
import { playUiSound } from "core/audio/uiSound";
import type { CarouselCardItem } from "core/types/carousel";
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

export const LIBRARY_TABS: LibraryTab[] = ["Mods", "Favorites", "Collections"];

export function imageSource(path?: string) {
  if (!path) return placeholderImg;
  if (/^(https?:|asset:|data:)/i.test(path)) return path;
  try {
    return convertFileSrc(path);
  } catch {
    return path;
  }
}

export function useModsLibrary({
  activeTab: controlledTab,
  onTabChange,
  onHasFavoritesChange,
  onSelectMod,
}: {
  activeTab?: LibraryTab;
  onTabChange?: (tab: LibraryTab) => void;
  onHasFavoritesChange?: (hasFavorites: boolean) => void;
  onSelectMod?: (modId: number) => void;
}) {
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
  const [importStep, setImportStep] = useState<
    "source" | "local" | "gamebanana"
  >("source");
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

  const visibleModItems = openCollection
    ? mods.filter((item) =>
        collections
          .find((collection) => collection.id === openCollection)
          ?.modIds.includes(item.id),
      )
    : activeTab === "Favorites"
      ? mods.filter(
          (item) => libraryMods.find((mod) => mod.id === item.id)?.favorite,
        )
      : mods;

  const hasFavorites = useMemo(
    () => libraryMods.some((mod) => mod.favorite),
    [libraryMods],
  );
  const visibleTabs = useMemo(
    () =>
      hasFavorites
        ? LIBRARY_TABS
        : LIBRARY_TABS.filter((tab) => tab !== "Favorites"),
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

  const perform = async (task: () => Promise<unknown>) => {
    try {
      await task();
      await refresh();
    } catch (reason) {
      setError(String(reason));
      playUiSound("error");
    }
  };

  const openNewCollectionDialog = () => {
    setCollectionName("");
    setCollectionTarget(null);
    setCollectionDialog("new");
  };

  const openRenameCollectionDialog = (target: LibraryCollection) => {
    setCollectionTarget(target);
    setCollectionName(target.name);
    setCollectionDialog("rename");
  };

  const openDeleteCollectionDialog = (target: LibraryCollection) => {
    setCollectionTarget(target);
    setCollectionDialog("delete");
  };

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

  const addModToNewCollection = (modId: string) => {
    void (async () => {
      try {
        const next = await createLibraryCollection(
          `Collection ${collections.length + 1}`,
        );
        await setLibraryCollectionMod(next.id, modId, true);
        await refresh();
        setNotice(`Created ${next.name}`);
        window.setTimeout(() => setNotice(null), 1800);
      } catch (reason) {
        setError(String(reason));
      }
    })();
  };

  const toggleFavorite = (modId: string) => {
    const record = libraryMods.find((mod) => mod.id === modId);
    if (record) {
      playUiSound(record.favorite ? "toggleOff" : "toggleOn");
      void perform(() => setLibraryModFavorite(modId, !record.favorite));
    }
  };

  const toggleModCollection = (modId: string, collectionNameValue: string) => {
    const record = collections.find(
      (value) => value.name === collectionNameValue,
    );
    if (record) {
      playUiSound(record.modIds.includes(modId) ? "toggleOff" : "toggleOn");
      void perform(() =>
        setLibraryCollectionMod(
          record.id,
          modId,
          !record.modIds.includes(modId),
        ),
      );
    }
  };

  const requestRemoveMod = (modId: string) => {
    const record = libraryMods.find((mod) => mod.id === modId);
    if (!record) return;
    const ownership = record.metadata.ownership;
    const managed = ownership === "managed";
    setRemoveRequest({ id: modId, name: record.name, managed });
  };

  const confirmRemoveMod = () => {
    if (!removeRequest) return;
    const request = removeRequest;
    setRemoveRequest(null);
    playUiSound("trash");
    void perform(() => uninstallLibraryMod(request.id, request.managed));
  };

  const manageMod = (item: CarouselCardItem) => {
    playUiSound("open");
    setManageItem(item);
  };

  const seeModDetails = (item: CarouselCardItem) => {
    playUiSound("open");
    openPageDetails(item);
  };

  const openModFolder = (modId: string) => {
    const record = libraryMods.find((mod) => mod.id === modId);
    if (record)
      void openLibraryModFolder(record.id).catch((reason: unknown) =>
        setError(String(reason)),
      );
  };

  const locateMod = (modId: string) => {
    void (async () => {
      const record = libraryMods.find((mod) => mod.id === modId);
      if (!record) return;
      const path = await open({
        directory: true,
        multiple: false,
        title: `Locate ${record.name}`,
      });
      if (path && typeof path === "string")
        await perform(() => repairLibraryMod(modId, path));
    })();
  };

  const saveManagedMod = (updatedItem: CarouselCardItem) => {
    void (async () => {
      const previous = libraryMods.find((mod) => mod.id === updatedItem.id);
      if (!previous) return;
      try {
        await renameLibraryMod(updatedItem.id, updatedItem.title);
        if (updatedItem.image !== imageSource(previous.artworkPath))
          await setLibraryModArtwork(updatedItem.id, updatedItem.image);
        const nextEngineIds =
          updatedItem.engineInstanceIds ??
          (updatedItem.engineInstanceId ? [updatedItem.engineInstanceId] : []);
        if (previous.kind !== "standalone")
          await setLibraryModEngines(updatedItem.id, nextEngineIds);
        await refresh();
        playUiSound("close");
        setManageItem(null);
      } catch (reason) {
        setError(String(reason));
      }
    })();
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

  return {
    activeTab,
    setActiveTab,
    visibleTabs,
    openCollection,
    setOpenCollection,
    libraryMods,
    engines,
    collections,
    mods,
    visibleModItems,
    notice,
    error,
    detailsItem,
    setDetailsItem,
    manageItem,
    setManageItem,
    importChoiceOpen,
    setImportChoiceOpen,
    importRequest,
    setImportRequest,
    importName,
    setImportName,
    copyImport,
    setCopyImport,
    importStep,
    setImportStep,
    linkTarget,
    setLinkTarget,
    removeRequest,
    setRemoveRequest,
    collectionDialog,
    setCollectionDialog,
    collectionTarget,
    collectionName,
    setCollectionName,
    openNewCollectionDialog,
    openRenameCollectionDialog,
    openDeleteCollectionDialog,
    saveCollectionDialog,
    launch,
    addModToNewCollection,
    toggleFavorite,
    toggleModCollection,
    requestRemoveMod,
    confirmRemoveMod,
    manageMod,
    seeModDetails,
    openModFolder,
    locateMod,
    saveManagedMod,
    importFolder,
    importArchive,
    submitImport,
    importGameBananaMod,
    linkGameBananaMod,
  };
}
