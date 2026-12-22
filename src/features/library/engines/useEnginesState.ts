import { useCallback, useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  duplicateEngineInstance,
  getEngineFamilies,
  getEngineInstances,
  isEngineRunning,
  launchEngineInstance,
  openEngineInstanceFolder,
  repairEngineInstance,
  setEngineInstanceIcon,
  stopEngineInstance,
  type EngineFamily,
  type EngineInstance,
} from "core/native/engines/engineService";
import {
  getLibraryMods,
  listenForLibraryChanges,
} from "core/native/library/libraryService";
import type { DependencyResolutionState } from "features/library/engines/EngineActionDialogs";

type Workflow = "add" | "import" | null;

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function useEnginesState({
  search: controlledSearch,
  onSearchChange,
}: {
  search?: string;
  onSearchChange?: (search: string) => void;
}) {
  const [families, setFamilies] = useState<EngineFamily[]>([]);
  const [instances, setInstances] = useState<EngineInstance[]>([]);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [localSearch, setLocalSearch] = useState("");
  const search = controlledSearch ?? localSearch;
  const setSearch = onSearchChange ?? setLocalSearch;
  const [workflow, setWorkflow] = useState<Workflow>(null);
  const [contextId, setContextId] = useState<string | null>(null);
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null);
  const [pendingRename, setPendingRename] = useState<EngineInstance | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [pendingUninstall, setPendingUninstall] =
    useState<EngineInstance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dependencyResolution, setDependencyResolution] =
    useState<DependencyResolutionState | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextInstances, nextFamilies] = await Promise.all([
        getEngineInstances(),
        getEngineFamilies(),
      ]);
      setInstances(nextInstances);
      setFamilies(nextFamilies);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    void listenForLibraryChanges(() => {
      if (live) void refresh();
    })
      .then((unsubscribe) => {
        if (live) stop = unsubscribe;
        else unsubscribe();
      })
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : String(reason)),
      );
    return () => {
      live = false;
      stop?.();
    };
  }, [refresh]);

  useEffect(() => {
    if (instances.length === 0) {
      setRunningIds((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let live = true;
    const check = async () => {
      const statuses = await Promise.all(
        instances.map(async (item) => ({
          id: item.id,
          running: await isEngineRunning(item.id).catch(() => false),
        })),
      );
      if (!live) return;
      const next = statuses.filter((item) => item.running).map((item) => item.id);
      setRunningIds((prev) => (sameStringArray(prev, next) ? prev : next));
    };
    void check();
    const timer = window.setInterval(() => void check(), 2500);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [instances]);

  useEffect(() => {
    if (!contextId) return;
    const close = () => setContextId(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextId]);

  const runningSet = useMemo(() => new Set(runningIds), [runningIds]);

  const familyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of instances) {
      counts.set(item.familyId, (counts.get(item.familyId) ?? 0) + 1);
    }
    return counts;
  }, [instances]);

  const visibleFamilies = useMemo(
    () => families.filter((family) => (familyCounts.get(family.id) ?? 0) > 0),
    [families, familyCounts],
  );

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return instances.filter((item) => {
      if (selectedFamily && item.familyId !== selectedFamily) return false;
      if (!query) return true;
      return `${item.name} ${item.familyName} ${item.version}`
        .toLowerCase()
        .includes(query);
    });
  }, [instances, search, selectedFamily]);

  const act = useCallback(
    async (action: () => Promise<unknown>) => {
      setError(null);
      try {
        await action();
        await refresh();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    },
    [refresh],
  );

  const toggleContextMenu = useCallback((id: string) => {
    setContextId((current) => (current === id ? null : id));
  }, []);

  const handleMenu = useCallback(
    async (action: string, instance: EngineInstance) => {
      setContextId(null);
      if (action === "launch")
        await act(() => launchEngineInstance(instance.id));
      if (action === "stop") await act(() => stopEngineInstance(instance.id));
      if (action === "rename") {
        setRenameValue(instance.name);
        setPendingRename(instance);
      }
      if (action === "duplicate")
        await act(() => duplicateEngineInstance(instance.id));
      if (action === "folder")
        await openEngineInstanceFolder(instance.id).catch((reason: unknown) =>
          setError(String(reason)),
        );
      if (action === "repair") {
        const path = await open({
          directory: true,
          multiple: false,
          title: `Locate ${instance.name}`,
        });
        if (path && typeof path === "string")
          await act(() => repairEngineInstance(instance.id, path));
      }
      if (action === "notes" && instance.releaseNotesUrl)
        await openUrl(instance.releaseNotesUrl).catch((reason: unknown) =>
          setError(String(reason)),
        );
      if (action === "uninstall") {
        const mods = await getLibraryMods().catch(() => []);
        const dependents = mods.filter((item) =>
          item.engineInstanceIds.includes(instance.id),
        );
        if (dependents.length)
          setDependencyResolution({
            engine: instance,
            mods: dependents,
            choices: Object.fromEntries(
              dependents.map((item) => [item.id, ""]),
            ),
          });
        else setPendingUninstall(instance);
      }
      if (action === "icon") {
        const path = await open({
          multiple: false,
          title: "Choose an engine icon",
          filters: [
            { name: "Image", extensions: ["png", "jpg", "jpeg", "webp"] },
          ],
        });
        if (path && typeof path === "string")
          await act(() => setEngineInstanceIcon(instance.id, path));
      }
    },
    [act],
  );

  return {
    families,
    instances,
    search,
    setSearch,
    workflow,
    setWorkflow,
    contextId,
    setContextId,
    selectedFamily,
    setSelectedFamily,
    pendingRename,
    setPendingRename,
    renameValue,
    setRenameValue,
    pendingUninstall,
    setPendingUninstall,
    loading,
    error,
    dependencyResolution,
    setDependencyResolution,
    runningSet,
    familyCounts,
    visibleFamilies,
    visible,
    refresh,
    act,
    toggleContextMenu,
    handleMenu,
  };
}
