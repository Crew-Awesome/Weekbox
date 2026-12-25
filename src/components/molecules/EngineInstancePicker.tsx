import { useRef, useState } from "react";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";
import { useTranslation } from "react-i18next";

export interface EngineInstancePickerOption {
  id: string;
  familyId: string;
  familyName: string;
  name: string;
  version: string;
  iconUrl: string;
}

export function EngineInstancePicker({
  instances,
  selectedIds,
  compatibleFamilyId,
  onAddEngine,
  onChange,
}: {
  instances: EngineInstancePickerOption[];
  selectedIds: string[];
  compatibleFamilyId?: string;
  onAddEngine?: () => void;
  onChange: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({ open, anchorRef, menuRef, align: "end" });
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const compatibleInstances = compatibleFamilyId
    ? instances.filter((instance) => instance.familyId === compatibleFamilyId)
    : instances;
  const visible = compatibleInstances.filter((instance) =>
    `${instance.familyName} ${instance.name} ${instance.version}`
      .toLocaleLowerCase()
      .includes(normalizedSearch),
  );
  const groups = Array.from(
    visible.reduce((map, instance) => {
      const group = map.get(instance.familyId) ?? {
        id: instance.familyId,
        name: instance.familyName,
        items: [],
      };
      group.items.push(instance);
      map.set(instance.familyId, group);
      return map;
    }, new Map<string, { id: string; name: string; items: EngineInstancePickerOption[] }>()),
  )
    .map(([, group]) => group)
    .sort((a, b) => {
      const aPriority = a.id === compatibleFamilyId ? 0 : 1;
      const bPriority = b.id === compatibleFamilyId ? 0 : 1;
      return aPriority - bPriority || a.name.localeCompare(b.name);
    });

  if (compatibleInstances.length === 0) {
    return (
      <div className="flex items-center justify-between gap-[0.75rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.625rem] text-[0.75rem]">
        <span className="text-[var(--wb-text-muted)]">
          {selectedIds.length === 0
            ? t("enginePicker.noCompatible")
            : t("enginePicker.existingAssigned", { count: selectedIds.length })}
        </span>
        {onAddEngine && (
          <button
            type="button"
            onClick={onAddEngine}
            className="flex-none text-[var(--wb-accent)] transition-colors hover:brightness-110"
          >
            {t("engines.add")}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-[0.375rem]">
        <button
          ref={anchorRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className="flex min-h-[2.5rem] min-w-0 flex-1 items-center justify-between gap-[0.75rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.75rem] text-left text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)]"
        >
          <span className="truncate">
            {selectedIds.length === 0
              ? t("enginePicker.unassigned")
              : t("enginePicker.assigned", { count: selectedIds.length })}
          </span>
          <span aria-hidden="true" className="text-[var(--wb-text-muted)]">
            ▾
          </span>
        </button>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="rounded-[0.375rem] px-[0.5rem] py-[0.5rem] text-[0.75rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
          >
            {t("common.clear")}
          </button>
        )}
      </div>
      {open && (
        <div
          ref={menuRef}
          style={menuStyle}
          className="z-40 flex w-[min(20rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.375rem] shadow-lg"
        >
          <input
            autoFocus
            aria-label={t("nav.searchEngineInstances")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
            }}
            placeholder={t("search.engines")}
            className="mb-[0.375rem] h-[2.25rem] w-full rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.625rem] text-[0.8125rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
          />
          <div
            role="listbox"
            aria-label={t("nav.engineInstances")}
            aria-multiselectable="true"
            className="wb-mobile-hide-y-scrollbar max-h-[15rem] overflow-y-auto"
          >
            {groups.map((group) => (
              <section key={group.id} aria-label={group.name}>
                {groups.length > 1 && (
                  <h4 className="px-[0.5rem] pb-[0.125rem] pt-[0.5rem] text-[0.625rem] uppercase tracking-[0.06em] text-[var(--wb-text-muted)]">
                    {group.name}
                  </h4>
                )}
                {group.items.map((instance) => {
                  const selected = selectedIds.includes(instance.id);
                  return (
                    <button
                      key={instance.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() =>
                        onChange(
                          selected
                            ? selectedIds.filter((id) => id !== instance.id)
                            : [...selectedIds, instance.id],
                        )
                      }
                      className={`flex w-full items-center gap-[0.5rem] rounded-[0.375rem] px-[0.5rem] py-[0.375rem] text-left transition-colors ${selected ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-hover)]"}`}
                    >
                      <img
                        src={instance.iconUrl}
                        alt=""
                        className="h-[1.75rem] w-[1.75rem] flex-none object-contain"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.75rem]">
                          {instance.name}
                        </span>
                        <span className="block truncate text-[0.625rem] text-[var(--wb-text-muted)]">
                          {instance.version}
                        </span>
                      </span>
                      {selected && (
                        <span aria-hidden="true" className="text-[0.75rem]">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </section>
            ))}
            {groups.length === 0 && (
              <p className="px-[0.5rem] py-[0.75rem] text-center text-[0.75rem] text-[var(--wb-text-muted)]">
                {t("enginePicker.noMatchingInstances")}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
