import {
  launchEngineInstance,
  renameEngineInstance,
  stopEngineInstance,
  uninstallEngineInstance,
} from "core/native/engines/engineService";
import { setLibraryModEngine } from "core/native/library/libraryService";
import { AddEngineDialog } from "features/library/engines/AddEngineDialog";
import {
  DependencyResolutionDialog,
  RenameEngineDialog,
  UninstallEngineDialog,
} from "features/library/engines/EngineActionDialogs";
import { EngineInstanceRow } from "features/library/engines/EngineInstanceRow";
import { ImportEngineDialog } from "features/library/engines/ImportEngineDialog";
import { engineIcon } from "features/library/engines/engineIcons";
import { EngineIcon, buttonClass } from "features/library/engines/engineUi";
import { useEnginesState } from "features/library/engines/useEnginesState";
import { useIsMobile } from "features/display/useIsMobile";
import { BoxedSearchBar } from "components/molecules/BoxedSearchBar";
import { useTranslation } from "react-i18next";

export function EnginesView({
  search: controlledSearch,
  onSearchChange,
}: {
  search?: string;
  onSearchChange?: (search: string) => void;
} = {}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const {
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
  } = useEnginesState({ search: controlledSearch, onSearchChange });

  return (
    <main
      className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.875rem] overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label={t("engines.title")}
    >
      <header className="flex flex-wrap items-center gap-[0.75rem]">
        {!isMobile && (
          <BoxedSearchBar
            value={search}
            placeholder={t("search.engines")}
            className="mr-auto w-full max-w-[20rem]"
            onChange={setSearch}
          />
        )}
        <div className="flex gap-[0.375rem]">
          <button
            type="button"
            onClick={() => setWorkflow("import")}
            className={buttonClass(true)}
          >
            {t("engines.import")}
          </button>
          <button
            type="button"
            onClick={() => setWorkflow("add")}
            className={buttonClass()}
          >
            {t("engines.add")}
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
        aria-label={t("nav.filterEngineFamilies")}
      >
        <button
          type="button"
          onClick={() => setSelectedFamily(null)}
          className={`rounded-[0.375rem] px-[0.625rem] py-[0.375rem] text-[0.75rem] ${selectedFamily === null ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"}`}
        >
          {t("common.all")} {" "}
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
        aria-label={t("nav.installedEngines")}
      >
        {loading && (
          <p className="py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {t("engines.loading")}
          </p>
        )}
        {!loading &&
          visible.map((instance) => {
            const running = runningSet.has(instance.id);
            return (
              <EngineInstanceRow
                key={instance.id}
                instance={instance}
                running={running}
                contextOpen={contextId === instance.id}
                onOpenContext={setContextId}
                onToggleContext={toggleContextMenu}
                onMenuAction={handleMenu}
                onToggleRun={() =>
                  void act(() =>
                    running
                      ? stopEngineInstance(instance.id)
                      : launchEngineInstance(instance.id),
                  )
                }
              />
            );
          })}
        {!loading && visible.length === 0 && (
          <p className="py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {instances.length
              ? t("engines.noMatchingInstances")
              : t("engines.noneInstalled")}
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
