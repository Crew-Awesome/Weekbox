import type { EngineInstance } from "core/native/engines/engineService";
import { useTranslation } from "react-i18next";
import type { LibraryMod } from "core/native/library/libraryService";
import { buttonClass } from "features/library/engines/engineUi";
import { ChoiceMenu } from "components/molecules/ChoiceMenu";

export interface DependencyResolutionState {
  engine: EngineInstance;
  mods: LibraryMod[];
  choices: Record<string, string>;
}

export function DependencyResolutionDialog({
  state,
  instances,
  onChangeChoice,
  onCancel,
  onConfirm,
}: {
  state: DependencyResolutionState;
  instances: EngineInstance[];
  onChangeChoice: (modId: string, instanceId: string) => void;
  onCancel: () => void;
  onConfirm: (current: DependencyResolutionState) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="engine-dependency-title"
        className="w-full max-w-[34rem] rounded-[0.625rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="engine-dependency-title" className="text-[1.125rem]">
          {t("engines.resolveAssignedMods")}
        </h2>
        <p className="mt-[0.375rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
          {t("engines.resolveDescription")}
        </p>
        <div className="mt-[0.75rem] flex max-h-[45vh] flex-col gap-[0.375rem] overflow-y-auto">
          {state.mods.map((item) => (
            <label
              key={item.id}
              className="flex items-center justify-between gap-[0.75rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem] text-[0.8125rem]"
            >
              <span className="min-w-0 truncate">{item.name}</span>
              <ChoiceMenu
                value={state.choices[item.id] ?? ""}
                ariaLabel={t("engines.familyLabel")}
                onChange={(value) => onChangeChoice(item.id, value)}
                className="max-w-[14rem]"
                options={[
                  { value: "", label: t("engines.leaveUnassigned") },
                  ...instances
                    .filter(
                      (candidate) =>
                        candidate.id !== state.engine.id &&
                        candidate.familyId === item.engineFamilyId,
                    )
                    .map((candidate) => ({
                      value: candidate.id,
                      label: candidate.name,
                    })),
                ]}
              />
            </label>
          ))}
        </div>
        <div className="mt-[0.875rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            className={buttonClass(true)}
            onClick={onCancel}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className={buttonClass()}
            onClick={() => onConfirm(state)}
          >
            {t("engines.resolveAndUninstall")}
          </button>
        </div>
      </section>
    </div>
  );
}

export function RenameEngineDialog({
  value,
  onChange,
  onCancel,
  onSave,
}: {
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="engine-rename-title"
        className="w-full max-w-[26rem] rounded-[0.625rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="engine-rename-title"
          className="font-[var(--wb-font-primary)] text-[1rem] uppercase"
        >
          {t("engines.renameInstance")}
        </h2>
        <label className="mt-[0.75rem] flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
          {t("engines.instanceName")}
          <input
            autoFocus
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
          />
        </label>
        <div className="mt-[0.875rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            className={buttonClass(true)}
            onClick={onCancel}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={!value.trim()}
            className={`${buttonClass()} disabled:opacity-50`}
            onClick={onSave}
          >
            {t("common.save")}
          </button>
        </div>
      </section>
    </div>
  );
}

export function UninstallEngineDialog({
  instance,
  onCancel,
  onConfirm,
}: {
  instance: EngineInstance;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="engine-uninstall-title"
        className="w-full max-w-[26rem] rounded-[0.625rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="engine-uninstall-title"
          className="font-[var(--wb-font-primary)] text-[1rem] uppercase"
        >
          {t("engines.uninstallQuestion")}
        </h2>
        <p className="mt-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
          {t(
            instance.ownership === "managed"
              ? "engines.uninstallManaged"
              : "engines.uninstallExternal",
            { name: instance.name },
          )}
        </p>
        <div className="mt-[0.875rem] flex justify-end gap-[0.5rem]">
          <button
            type="button"
            className={buttonClass(true)}
            onClick={onCancel}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="rounded-[0.375rem] bg-[var(--wb-danger)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-bg-app)]"
            onClick={onConfirm}
          >
            {t("engines.remove")}
          </button>
        </div>
      </section>
    </div>
  );
}
