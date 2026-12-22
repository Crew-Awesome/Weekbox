import type { EngineInstance } from "core/native/engines/engineService";
import { EngineInstanceContextMenu } from "features/library/engines/EngineInstanceContextMenu";
import { engineIcon } from "features/library/engines/engineIcons";
import { EngineIcon, buttonClass } from "features/library/engines/engineUi";

export function EngineInstanceRow({
  instance,
  running,
  contextOpen,
  onOpenContext,
  onToggleContext,
  onMenuAction,
  onToggleRun,
}: {
  instance: EngineInstance;
  running: boolean;
  contextOpen: boolean;
  onOpenContext: (id: string) => void;
  onToggleContext: (id: string) => void;
  onMenuAction: (action: string, instance: EngineInstance) => void;
  onToggleRun: () => void;
}) {
  const defaultName = `${instance.familyName} ${instance.version}`
    .trim()
    .toLowerCase();
  const customName = instance.name.trim().toLowerCase() !== defaultName;

  return (
    <div
      onContextMenu={(event) => {
        event.preventDefault();
        onOpenContext(instance.id);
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
        <span className="text-[0.75rem] text-[var(--wb-danger)]">Missing</span>
      ) : (
        <span
          className={`h-[0.45rem] w-[0.45rem] flex-none rounded-full ${running ? "bg-[var(--wb-accent)]" : "bg-[var(--wb-text-muted)] opacity-40"}`}
          title={running ? "Running" : "Stopped"}
        />
      )}
      <button
        type="button"
        disabled={instance.missing && !running}
        onClick={onToggleRun}
        className={`${buttonClass()} min-w-[5.25rem] disabled:cursor-not-allowed disabled:opacity-40`}
      >
        {running ? "Stop" : "Launch"}
      </button>
      <EngineInstanceContextMenu
        instance={instance}
        open={contextOpen}
        running={running}
        onToggle={onToggleContext}
        onAction={onMenuAction}
      />
    </div>
  );
}
