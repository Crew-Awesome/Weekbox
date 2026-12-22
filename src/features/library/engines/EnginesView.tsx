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
  renameEngineInstance,
  repairEngineInstance,
  setEngineInstanceIcon,
  stopEngineInstance,
  uninstallEngineInstance,
  type EngineFamily,
  type EngineInstance,
} from "core/native/engines/engineService";
import {
  getLibraryMods,
  listenForLibraryChanges,
  setLibraryModEngine,
} from "core/native/library/libraryService";
import { AddEngineDialog } from "features/library/engines/AddEngineDialog";
import {
  DependencyResolutionDialog,
  RenameEngineDialog,
  UninstallEngineDialog,
  type DependencyResolutionState,
} from "features/library/engines/EngineActionDialogs";
import { EngineInstanceContextMenu } from "features/library/engines/EngineInstanceContextMenu";
import { ImportEngineDialog } from "features/library/engines/ImportEngineDialog";
import { engineIcon } from "features/library/engines/engineIcons";
import { EngineIcon, buttonClass } from "features/library/engines/engineUi";

type Workflow = "add" | "import" | null;

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function EnginesView() {
  const [families, setFamilies] = useState<EngineFamily[]>([]);
  const [instances, setInstances] = useState<EngineInstance[]>([]);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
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

  return (
    <main
      className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.875rem] overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Engines"
    >
      <header className="flex flex-wrap items-center gap-[0.75rem]">
        <label className="mr-auto flex w-full max-w-[17rem] items-center gap-[0.5rem] rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.45rem] text-[0.75rem] text-[var(--wb-text-muted)] sm:w-[17rem]">
          <svg
            className="h-4 w-4 flex-none"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            aria-label="Search installed engines"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search engines"
            className="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-[var(--wb-text-primary)] outline-none placeholder:text-[var(--wb-text-muted)]"
          />
        </label>
        <div className="flex gap-[0.375rem]">
          <button
            type="button"
            onClick={() => setWorkflow("import")}
            className={buttonClass(true)}
          >
            Import Engine
          </button>
          <button
            type="button"
            onClick={() => setWorkflow("add")}
            className={buttonClass()}
          >
            Add Engine
          </button>
        </div>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.75rem] py-[0.5rem] text-[0.75rem] text-[var(--wb-danger)]"
        >
          {error}
        </p>
      )}
      <nav
        className="flex flex-wrap items-center gap-[0.25rem]"
        aria-label="Filter engines by family"
      >
        <button
          type="button"
          onClick={() => setSelectedFamily(null)}
          className={`rounded-[0.375rem] px-[0.625rem] py-[0.375rem] text-[0.75rem] ${selectedFamily === null ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"}`}
        >
          All{" "}
          <span className="ml-[0.25rem] tabular-nums">{instances.length}</span>
        </button>
        {visibleFamilies.map((family) => (
          <button
            key={family.id}
            type="button"
            onClick={() => setSelectedFamily(family.id)}
            aria-pressed={selectedFamily === family.id}
            className={`flex items-center gap-[0.375rem] rounded-[0.375rem] px-[0.5rem] py-[0.3rem] text-[0.75rem] ${selectedFamily === family.id ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"}`}
          >
            <EngineIcon
              src={engineIcon(family.id)}
              name={family.name}
              size="h-5 w-5"
            />
            <span>{family.name}</span>
            <span className="tabular-nums">
              {familyCounts.get(family.id) ?? 0}
            </span>
          </button>
        ))}
      </nav>
      <section
        className="flex flex-col gap-[0.375rem]"
        aria-label="Installed engines"
      >
        {loading && (
          <p className="py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            Loading installed engines…
          </p>
        )}
        {!loading &&
          visible.map((instance) => {
            const running = runningSet.has(instance.id);
            const defaultName = `${instance.familyName} ${instance.version}`
              .trim()
              .toLowerCase();
            const customName =
              instance.name.trim().toLowerCase() !== defaultName;
            return (
              <div
                key={instance.id}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextId(instance.id);
                }}
                className="relative flex min-w-0 flex-wrap items-center gap-x-[0.75rem] gap-y-[0.5rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] px-[0.75rem] py-[0.625rem] transition-colors hover:bg-[var(--wb-bg-surface-hover)] sm:flex-nowrap sm:px-[1rem]"
              >
                <EngineIcon
                  src={engineIcon(instance.icon)}
                  name={instance.familyName}
                  size="h-11 w-11 sm:h-12 sm:w-12"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem] font-medium text-[var(--wb-text-primary)]">
                    {customName ? instance.name : instance.familyName}
                  </p>
                  <p className="truncate text-[0.75rem] text-[var(--wb-text-muted)]">
                    {customName ? instance.familyName : ""}
                    {instance.modAssociations.length
                      ? `${customName ? " · " : ""}${instance.modAssociations.length} ${instance.modAssociations.length === 1 ? "mod" : "mods"}`
                      : ""}
                  </p>
                </div>
                <span className="mr-auto text-[0.8125rem] tabular-nums text-[var(--wb-text-muted)] sm:mr-0">
                  {instance.version}
                </span>
                {instance.missing ? (
                  <span className="text-[0.75rem] text-[var(--wb-danger)]">
                    Missing
                  </span>
                ) : (
                  <span
                    className={`h-[0.45rem] w-[0.45rem] flex-none rounded-full ${running ? "bg-[var(--wb-accent)]" : "bg-[var(--wb-text-muted)] opacity-40"}`}
                    title={running ? "Running" : "Stopped"}
                  />
                )}
                <button
                  type="button"
                  disabled={instance.missing && !running}
                  onClick={() =>
                    void act(() =>
                      running
                        ? stopEngineInstance(instance.id)
                        : launchEngineInstance(instance.id),
                    )
                  }
                  className={`${buttonClass()} min-w-[5.25rem] disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {running ? "Stop" : "Launch"}
                </button>
                <EngineInstanceContextMenu
                  instance={instance}
                  open={contextId === instance.id}
                  running={running}
                  onToggle={toggleContextMenu}
                  onAction={handleMenu}
                />
              </div>
            );
          })}
        {!loading && visible.length === 0 && (
          <p className="py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {instances.length
              ? "No matching engine instances."
              : "No engines installed yet."}
          </p>
        )}
      </section>
      {dependencyResolution && (
        <DependencyResolutionDialog
          state={dependencyResolution}
          instances={instances}
          onChangeChoice={(modId, instanceId) =>
            setDependencyResolution((current) =>
              current
                ? {
                    ...current,
                    choices: { ...current.choices, [modId]: instanceId },
                  }
                : current,
            )
          }
          onCancel={() => setDependencyResolution(null)}
          onConfirm={(current) => {
            setDependencyResolution(null);
            void act(async () => {
              for (const item of current.mods) {
                const choice = current.choices[item.id];
                await setLibraryModEngine(item.id, choice || undefined);
              }
              await uninstallEngineInstance(current.engine.id);
            });
          }}
        />
      )}
      {pendingRename && (
        <RenameEngineDialog
          value={renameValue}
          onChange={setRenameValue}
          onCancel={() => setPendingRename(null)}
          onSave={() => {
            const current = pendingRename;
            setPendingRename(null);
            if (current)
              void act(() => renameEngineInstance(current.id, renameValue));
          }}
        />
      )}
      {pendingUninstall && (
        <UninstallEngineDialog
          instance={pendingUninstall}
          onCancel={() => setPendingUninstall(null)}
          onConfirm={() => {
            const current = pendingUninstall;
            setPendingUninstall(null);
            if (current) void act(() => uninstallEngineInstance(current.id));
          }}
        />
      )}
      {workflow === "add" && (
        <AddEngineDialog
          families={families}
          onClose={() => setWorkflow(null)}
          onInstalled={() => void refresh()}
          onImportCustom={() => setWorkflow("import")}
        />
      )}
      {workflow === "import" && (
        <ImportEngineDialog
          families={families}
          onClose={() => setWorkflow(null)}
          onImported={() => void refresh()}
        />
      )}
    </main>
  );
}
